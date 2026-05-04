import { NextRequest, NextResponse } from "next/server";
import type { ApiRequest, ApiResponse, PublicGameState, ServerGameState } from "@/lib/types";
import {
  createGame,
  getPublicState,
  submitHumanClue,
  generateNextLlmClue,
  submitVotes,
  resolveVotingOutcome,
  resolveFinalOutcome,
  generateLlmImpostorGuess,
  resetGame,
  saveGame,
  getGame,
} from "@/lib/game";
import { analyzeCluesAgainstTarget } from "@/lib/embeddings";

function err(message: string, status = 400): NextResponse<ApiResponse> {
  return NextResponse.json({ ok: false, error: message }, { status });
}

/** Final public state + one-shot embeddings analysis (game must already be `done`). */
async function finalPublicState(
  game: ServerGameState,
  humanPlayerId: string
): Promise<PublicGameState> {
  const base = getPublicState(game, humanPlayerId);
  try {
    const embeddingsAnalysis = await analyzeCluesAgainstTarget(
      game.targetWord,
      game.clues,
      game.players
    );
    return { ...base, embeddingsAnalysis };
  } catch {
    return {
      ...base,
      embeddingsAnalysisError: "Embeddings analysis unavailable.",
    };
  }
}

export async function POST(req: NextRequest): Promise<NextResponse<ApiResponse>> {
  let body: ApiRequest;
  try {
    body = await req.json();
  } catch {
    return err("Invalid JSON body");
  }

  // ── start_game ────────────────────────────────────────────────────────────
  if (body.action === "start_game") {
    const total = body.totalPlayers;
    if (total < 4 || total > 6) return err("totalPlayers must be 4–6");

    const { game, humanPlayerId } = createGame({
      humanName: body.humanName?.trim() || "You",
      totalPlayers: total,
    });
    saveGame(game);

    return NextResponse.json({
      ok: true,
      state: getPublicState(game, humanPlayerId),
      humanPlayerId,
    });
  }

  // ── All other actions need gameId ─────────────────────────────────────────
  if (!("gameId" in body && typeof body.gameId === "string")) {
    return err("Missing gameId");
  }

  const gameId = body.gameId;
  const game = getGame(gameId);
  if (!game) return err("Game not found", 404);

  // ── reset ─────────────────────────────────────────────────────────────────
  if (body.action === "reset") {
    resetGame(gameId);
    return NextResponse.json({ ok: true });
  }

  const humanPlayerId = (body as { humanPlayerId: string }).humanPlayerId;

  // ── submit_human_clue ─────────────────────────────────────────────────────
  if (body.action === "submit_human_clue") {
    if (game.phase !== "clue") return err("Not in clue phase");
    const currentId = game.turnOrder[game.currentTurnIndex];
    if (currentId !== humanPlayerId) return err("Not your turn");

    const rawClue = body.clue?.trim();
    if (!rawClue) return err("Clue is required");

    submitHumanClue(game, humanPlayerId, rawClue);
    saveGame(game);
    return NextResponse.json({ ok: true, state: getPublicState(game, humanPlayerId) });
  }

  // ── advance ───────────────────────────────────────────────────────────────
  if (body.action === "advance") {
    if (game.phase !== "clue") return err("Not in clue phase");
    const currentId = game.turnOrder[game.currentTurnIndex];
    const currentPlayer = game.players.find((p) => p.id === currentId)!;
    if (currentPlayer.isHuman) return err("Human must submit their own clue");

    await generateNextLlmClue(game);
    saveGame(game);
    return NextResponse.json({ ok: true, state: getPublicState(game, humanPlayerId) });
  }

  // ── submit_vote ───────────────────────────────────────────────────────────
  if (body.action === "submit_vote") {
    if (game.phase !== "vote") return err("Not in vote phase");

    const votedForId = body.votedForPlayerId;
    if (!votedForId) return err("votedForPlayerId is required");
    if (votedForId === humanPlayerId) return err("Cannot vote for yourself");
    if (!game.players.find((p) => p.id === votedForId)) return err("Invalid player id");

    await submitVotes(game, votedForId);

    const { impostorVotedOut, impostorId } = resolveVotingOutcome(game);
    const impostorPlayer = game.players.find((p) => p.id === impostorId)!;

    if (!impostorVotedOut) {
      resolveFinalOutcome(game);
      const finalState = await finalPublicState(game, humanPlayerId);
      deleteGameAndReturn(gameId);
      return NextResponse.json({ ok: true, state: finalState });
    }

    if (impostorPlayer.isHuman) {
      // Human impostor gets to guess
      game.phase = "impostor_guess";
      saveGame(game);
      return NextResponse.json({ ok: true, state: getPublicState(game, humanPlayerId) });
    } else {
      // LLM impostor: auto-generate guess
      const guess = await generateLlmImpostorGuess(game);
      resolveFinalOutcome(game, guess);
      const finalState = await finalPublicState(game, humanPlayerId);
      deleteGameAndReturn(gameId);
      return NextResponse.json({ ok: true, state: finalState });
    }
  }

  // ── submit_impostor_guess ─────────────────────────────────────────────────
  if (body.action === "submit_impostor_guess") {
    if (game.phase !== "impostor_guess") return err("Not in impostor_guess phase");

    const guess = body.guessedWord?.trim() || "";
    resolveFinalOutcome(game, guess);
    const finalState = await finalPublicState(game, humanPlayerId);
    deleteGameAndReturn(gameId);
    return NextResponse.json({ ok: true, state: finalState });
  }

  return err("Unknown action");
}

function deleteGameAndReturn(gameId: string): void {
  resetGame(gameId);
}
