import { randomUUID } from "crypto";
import type {
  ServerGameState,
  PublicGameState,
  PublicPlayer,
  Player,
  ClueEntry,
  VoteEntry,
} from "./types";
import { deleteGame, getGame, saveGame } from "./store";
import {
  buildSafeCluePrompt,
  buildImpostorCluePrompt,
  buildVotePrompt,
  buildImpostorGuessPrompt,
} from "./prompts";
import { getClue, getVote, getImpostorGuess } from "./llm";

// ── Word bank ──────────────────────────────────────────────────────────────

const WORD_BANK: Array<{ word: string; hint: string }> = [
  { word: "apple", hint: "fruit" },
  { word: "airplane", hint: "transport" },
  { word: "hospital", hint: "place" },
  { word: "pirate", hint: "person" },
  { word: "desert", hint: "nature" },
  { word: "guitar", hint: "instrument" },
  { word: "castle", hint: "building" },
  { word: "volcano", hint: "nature" },
  { word: "teacher", hint: "job" },
  { word: "supermarket", hint: "place" },
];

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Public helpers ─────────────────────────────────────────────────────────

function playerNames(game: ServerGameState): Record<string, string> {
  const map: Record<string, string> = {};
  for (const p of game.players) map[p.id] = p.name;
  return map;
}

// ── createGame ─────────────────────────────────────────────────────────────

export function createGame(config: {
  humanName: string;
  totalPlayers: number;
}): { game: ServerGameState; humanPlayerId: string } {
  const { humanName, totalPlayers } = config;
  const { word: targetWord, hint: impostorHint } = pickRandom(WORD_BANK);

  const humanId = "p0";
  const players: Player[] = [];

  // Assign impostor randomly
  const impostorIndex = Math.floor(Math.random() * totalPlayers);

  for (let i = 0; i < totalPlayers; i++) {
    const id = `p${i}`;
    const isHuman = i === 0;
    const isImpostor = i === impostorIndex;
    players.push({
      id,
      name: isHuman ? humanName || "You" : `Player ${i + 1}`,
      isHuman,
      role: isImpostor ? "impostor" : "safe",
      revealedWord: isImpostor ? undefined : targetWord,
      hint: isImpostor ? impostorHint : undefined,
    });
  }

  const turnOrder = shuffle(players.map((p) => p.id));

  const game: ServerGameState = {
    gameId: randomUUID(),
    phase: "clue",
    round: 1,
    totalRounds: 3,
    turnOrder,
    currentTurnIndex: 0,
    players,
    targetWord,
    impostorHint,
    clues: [],
    votes: [],
    llmLogs: [],
  };

  return { game, humanPlayerId: humanId };
}

// ── getPublicState ─────────────────────────────────────────────────────────

export function getPublicState(
  game: ServerGameState,
  humanPlayerId: string
): PublicGameState {
  const isDone = game.phase === "done";
  const humanPlayer = game.players.find((p) => p.id === humanPlayerId);
  const impostorPlayer = game.players.find((p) => p.role === "impostor");

  const players: PublicPlayer[] = game.players.map((p) => ({
    id: p.id,
    name: p.name,
    isHuman: p.isHuman,
    role: isDone ? p.role : undefined,
  }));

  return {
    gameId: game.gameId,
    phase: game.phase,
    round: game.round,
    totalRounds: game.totalRounds,
    turnOrder: game.turnOrder,
    currentTurnIndex: game.currentTurnIndex,
    players,
    clues: game.clues,
    votes: game.votes,
    winner: game.winner,
    finalGuessedWord: game.finalGuessedWord,
    targetWord: isDone ? game.targetWord : undefined,
    impostorId: isDone ? impostorPlayer?.id : undefined,
    humanRole: humanPlayer?.role,
    humanWord:
      humanPlayer?.role === "safe"
        ? humanPlayer.revealedWord
        : humanPlayer?.hint,
    llmLogs: isDone ? game.llmLogs : undefined,
  };
}

// ── clue phase helpers ─────────────────────────────────────────────────────

export function submitHumanClue(
  game: ServerGameState,
  playerId: string,
  rawClue: string
): void {
  const clue = rawClue.trim().split(/\s+/)[0].toLowerCase();
  game.clues.push({ round: game.round, playerId, clue });
  advanceTurn(game);
}

function advanceTurn(game: ServerGameState): void {
  game.currentTurnIndex++;
  if (game.currentTurnIndex >= game.turnOrder.length) {
    // All players have gone this round
    game.currentTurnIndex = 0;
    if (game.round < game.totalRounds) {
      game.round++;
    } else {
      game.phase = "vote";
    }
  }
}

export function allCluesSubmittedForRound(game: ServerGameState): boolean {
  const cluesThisRound = game.clues.filter((c) => c.round === game.round);
  return cluesThisRound.length >= game.players.length;
}

export async function generateNextLlmClue(
  game: ServerGameState
): Promise<void> {
  const playerId = game.turnOrder[game.currentTurnIndex];
  const player = game.players.find((p) => p.id === playerId)!;
  const names = playerNames(game);

  let prompt: string;
  if (player.role === "safe") {
    prompt = buildSafeCluePrompt(
      game.round,
      game.totalRounds,
      player.revealedWord!,
      player.name,
      game.clues,
      names
    );
  } else {
    prompt = buildImpostorCluePrompt(
      game.round,
      game.totalRounds,
      player.hint!,
      player.name,
      game.clues,
      names
    );
  }

  const clue = await getClue(
    prompt,
    game.llmLogs,
    `Clue — ${player.name} (${player.role})`
  );
  game.clues.push({ round: game.round, playerId, clue });
  advanceTurn(game);
}

// ── vote phase ─────────────────────────────────────────────────────────────

export async function submitVotes(
  game: ServerGameState,
  humanVotePlayerId: string
): Promise<void> {
  const humanPlayer = game.players.find((p) => p.isHuman)!;
  game.votes.push({
    voterId: humanPlayer.id,
    votedForPlayerId: humanVotePlayerId,
  });

  const names = playerNames(game);

  for (const player of game.players) {
    if (player.isHuman) continue;

    const candidates = game.players
      .filter((p) => p.id !== player.id)
      .map((p) => ({ id: p.id, name: p.name }));

    const fallbackId = candidates[0].id;

    const prompt = buildVotePrompt(
      game.round,
      player.name,
      player.role,
      player.role === "safe" ? player.revealedWord : undefined,
      player.role === "impostor" ? player.hint : undefined,
      game.clues,
      names,
      candidates
    );

    const validIds = candidates.map((c) => c.id);
    const voted = await getVote(
      prompt,
      validIds,
      fallbackId,
      game.llmLogs,
      `Vote — ${player.name}`
    );
    game.votes.push({ voterId: player.id, votedForPlayerId: voted });
  }
}

export function resolveVotingOutcome(game: ServerGameState): {
  impostorVotedOut: boolean;
  impostorId: string;
} {
  const tally: Record<string, number> = {};
  for (const v of game.votes) {
    tally[v.votedForPlayerId] = (tally[v.votedForPlayerId] ?? 0) + 1;
  }

  let maxVotes = 0;
  let mostVotedId = "";
  for (const [id, count] of Object.entries(tally)) {
    if (count > maxVotes) {
      maxVotes = count;
      mostVotedId = id;
    }
  }

  const impostorPlayer = game.players.find((p) => p.role === "impostor")!;
  const impostorVotedOut = mostVotedId === impostorPlayer.id;

  return { impostorVotedOut, impostorId: impostorPlayer.id };
}

// ── final outcome ──────────────────────────────────────────────────────────

export function resolveFinalOutcome(
  game: ServerGameState,
  impostorGuess?: string
): void {
  const { impostorVotedOut } = resolveVotingOutcome(game);

  if (!impostorVotedOut) {
    game.winner = "impostor";
    game.phase = "done";
    return;
  }

  // Impostor was voted out
  const guessedWord = impostorGuess ?? "";
  game.finalGuessedWord = guessedWord;

  if (
    guessedWord.trim().toLowerCase() === game.targetWord.toLowerCase()
  ) {
    game.winner = "impostor";
  } else {
    game.winner = "safe";
  }
  game.phase = "done";
}

export async function generateLlmImpostorGuess(
  game: ServerGameState
): Promise<string> {
  const impostor = game.players.find((p) => p.role === "impostor")!;
  const names = playerNames(game);
  const prompt = buildImpostorGuessPrompt(
    impostor.hint!,
    impostor.name,
    game.clues,
    names
  );
  return await getImpostorGuess(
    prompt,
    game.llmLogs,
    `Impostor guess — ${impostor.name}`
  );
}

// ── reset ──────────────────────────────────────────────────────────────────

export function resetGame(gameId: string): void {
  deleteGame(gameId);
}

// Re-export store helpers for convenience in route
export { saveGame, getGame, deleteGame };
