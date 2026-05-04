import OpenAI from "openai";
import type {
  ClueEntry,
  EmbeddingsAnalysisResult,
  EmbeddingsClueAnalysis,
  EmbeddingsPlayerSummary,
  Player,
} from "./types";

function embeddingModel(): string {
  return process.env.OPENAI_EMBEDDING_MODEL ?? "text-embedding-3-small";
}

let _client: OpenAI | null = null;

function openai(): OpenAI {
  if (!_client) {
    _client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return _client;
}

function norm(s: string): string {
  return s.trim().toLowerCase();
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/** Cosine similarity between two same-length vectors (computed in TypeScript). */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

export async function getEmbedding(text: string): Promise<number[]> {
  const input = norm(text);
  if (!input) throw new Error("empty text");
  const res = await openai().embeddings.create({
    model: embeddingModel(),
    input,
  });
  const vec = res.data[0]?.embedding;
  if (!vec?.length) throw new Error("empty embedding");
  return vec;
}

function playerNameFor(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? id;
}

/**
 * Embed target once, each clue once, cosine vs target per clue, then per-player aggregates.
 * Skips clues whose embedding fails (similarity null). Does not throw on per-clue failure.
 */
export async function analyzeCluesAgainstTarget(
  targetWord: string,
  clues: ClueEntry[],
  players: Player[]
): Promise<EmbeddingsAnalysisResult> {
  const targetNorm = norm(targetWord);
  const clueAnalyses: EmbeddingsClueAnalysis[] = [];

  let targetEmbedding: number[];
  try {
    targetEmbedding = await getEmbedding(targetNorm);
  } catch {
    return {
      targetWord: targetNorm,
      clueAnalyses: clues.map((c) => ({
        round: c.round,
        playerId: c.playerId,
        playerName: playerNameFor(players, c.playerId),
        clue: c.clue,
        cosineSimilarity: null,
      })),
      playerSummaries: players.map((p) => ({
        playerId: p.id,
        playerName: p.name,
        clueCount: 0,
        totalCosineSimilarity: 0,
        averageCosineSimilarity: 0,
      })),
      predictedImpostorPlayerId: null,
      predictedImpostorPlayerName: null,
    };
  }

  for (const c of clues) {
    const playerName = playerNameFor(players, c.playerId);
    const clueNorm = norm(c.clue);
    let sim: number | null = null;
    if (clueNorm) {
      try {
        const clueEmb = await getEmbedding(clueNorm);
        sim = round4(cosineSimilarity(clueEmb, targetEmbedding));
      } catch {
        sim = null;
      }
    }
    clueAnalyses.push({
      round: c.round,
      playerId: c.playerId,
      playerName,
      clue: c.clue,
      cosineSimilarity: sim,
    });
  }

  const byPlayer: Record<
    string,
    { name: string; sims: number[] }
  > = {};
  for (const p of players) {
    byPlayer[p.id] = { name: p.name, sims: [] };
  }
  for (const row of clueAnalyses) {
    if (row.cosineSimilarity !== null) {
      byPlayer[row.playerId]?.sims.push(row.cosineSimilarity);
    }
  }

  const playerSummaries: EmbeddingsPlayerSummary[] = players.map((p) => {
    const sims = byPlayer[p.id]?.sims ?? [];
    const clueCount = sims.length;
    const total = sims.reduce((a, b) => a + b, 0);
    const avg = clueCount > 0 ? total / clueCount : 0;
    return {
      playerId: p.id,
      playerName: p.name,
      clueCount,
      totalCosineSimilarity: round4(total),
      averageCosineSimilarity: round4(avg),
    };
  });

  let bestId: string | null = null;
  let bestName: string | null = null;
  let lowestAvg = Infinity;
  for (const s of playerSummaries) {
    if (s.clueCount === 0) continue;
    if (
      bestId === null ||
      s.averageCosineSimilarity < lowestAvg ||
      (s.averageCosineSimilarity === lowestAvg && s.playerId < bestId)
    ) {
      lowestAvg = s.averageCosineSimilarity;
      bestId = s.playerId;
      bestName = s.playerName;
    }
  }

  if (bestId === null) {
    bestName = null;
  }

  return {
    targetWord: targetNorm,
    clueAnalyses,
    playerSummaries,
    predictedImpostorPlayerId: bestId,
    predictedImpostorPlayerName: bestName,
  };
}
