export type Role = "safe" | "impostor";
export type Phase = "setup" | "clue" | "vote" | "impostor_guess" | "done";

export interface Player {
  id: string;
  name: string;
  isHuman: boolean;
  role: Role;
  /** For safe players only (server-side, never sent to client during game) */
  revealedWord?: string;
  /** For impostor only (server-side, never sent to client during game) */
  hint?: string;
}

export interface ClueEntry {
  round: number;
  playerId: string;
  clue: string;
}

export interface VoteEntry {
  voterId: string;
  votedForPlayerId: string;
}

/** One clue vs target embedding similarity (end-of-game analysis only) */
export interface EmbeddingsClueAnalysis {
  round: number;
  playerId: string;
  playerName: string;
  clue: string;
  cosineSimilarity: number | null;
}

export interface EmbeddingsPlayerSummary {
  playerId: string;
  playerName: string;
  clueCount: number;
  totalCosineSimilarity: number;
  averageCosineSimilarity: number;
}

export interface EmbeddingsAnalysisResult {
  targetWord: string;
  clueAnalyses: EmbeddingsClueAnalysis[];
  playerSummaries: EmbeddingsPlayerSummary[];
  predictedImpostorPlayerId: string | null;
  predictedImpostorPlayerName: string | null;
}

export type LlmLogKind = "clue" | "vote" | "impostor_guess";

/** One OpenAI call: full prompt and raw model output (for evaluation / debugging) */
export interface LlmLogEntry {
  kind: LlmLogKind;
  /** Short context, e.g. who acted */
  label: string;
  prompt: string;
  /** Raw assistant message (usually JSON) */
  output: string;
  attempt: number;
}

/** Full server-side state — never send this to the client directly */
export interface ServerGameState {
  gameId: string;
  phase: Phase;
  round: number;
  totalRounds: number;
  turnOrder: string[]; // player ids
  currentTurnIndex: number;
  players: Player[];
  targetWord: string;
  impostorHint: string;
  clues: ClueEntry[];
  votes: VoteEntry[];
  winner?: "safe" | "impostor";
  finalGuessedWord?: string;
  llmLogs: LlmLogEntry[];
}

/** Sanitized state sent to the client — no hidden info about other players */
export interface PublicPlayer {
  id: string;
  name: string;
  isHuman: boolean;
  /** Only revealed on the "done" phase */
  role?: Role;
}

export interface PublicGameState {
  gameId: string;
  phase: Phase;
  round: number;
  totalRounds: number;
  turnOrder: string[];
  currentTurnIndex: number;
  players: PublicPlayer[];
  clues: ClueEntry[];
  votes: VoteEntry[];
  winner?: "safe" | "impostor";
  finalGuessedWord?: string;
  /** Target word — only populated on "done" phase */
  targetWord?: string;
  /** Impostor id — only populated on "done" phase */
  impostorId?: string;
  /** The human player's private info for this session */
  humanRole?: Role;
  humanWord?: string; // target word if safe, hint if impostor
  /** Full LLM prompt/response trace — only on phase "done" */
  llmLogs?: LlmLogEntry[];
  /** Cosine similarity of clue embeddings vs target — only on phase "done" */
  embeddingsAnalysis?: EmbeddingsAnalysisResult;
  /** If embeddings analysis could not be completed */
  embeddingsAnalysisError?: string;
}

// ── API types ──────────────────────────────────────────────────────────────

export interface StartGameRequest {
  action: "start_game";
  humanName?: string;
  totalPlayers: number;
}

export interface SubmitHumanClueRequest {
  action: "submit_human_clue";
  gameId: string;
  humanPlayerId: string;
  clue: string;
}

export interface AdvanceRequest {
  action: "advance";
  gameId: string;
  humanPlayerId: string;
}

export interface SubmitVoteRequest {
  action: "submit_vote";
  gameId: string;
  humanPlayerId: string;
  votedForPlayerId: string;
}

export interface SubmitImpostorGuessRequest {
  action: "submit_impostor_guess";
  gameId: string;
  humanPlayerId: string;
  guessedWord: string;
}

export interface ResetRequest {
  action: "reset";
  gameId: string;
}

export type ApiRequest =
  | StartGameRequest
  | SubmitHumanClueRequest
  | AdvanceRequest
  | SubmitVoteRequest
  | SubmitImpostorGuessRequest
  | ResetRequest;

export interface ApiResponse {
  ok: boolean;
  state?: PublicGameState;
  humanPlayerId?: string;
  error?: string;
}
