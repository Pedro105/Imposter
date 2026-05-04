"use client";

import { useState, useEffect, useCallback, type CSSProperties } from "react";
import type {
  PublicGameState,
  ApiResponse,
  ClueEntry,
  LlmLogEntry,
} from "@/lib/types";

// ── API helper ─────────────────────────────────────────────────────────────

async function api(body: object): Promise<ApiResponse> {
  const res = await fetch("/api/game", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

// ── Setup screen ───────────────────────────────────────────────────────────

function SetupScreen({
  onStart,
}: {
  onStart: (name: string, total: number) => void;
}) {
  const [name, setName] = useState("");
  const [total, setTotal] = useState(5);

  return (
    <div className="setup-screen">
      <h1 className="game-title">Imposter Word Game</h1>
      <p className="game-desc">
        One word. One impostor. Can you find them before they blend in?
      </p>
      <div className="setup-form">
        <label>
          Your name
          <input
            type="text"
            placeholder="You"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
          />
        </label>
        <label>
          Total players
          <select
            value={total}
            onChange={(e) => setTotal(Number(e.target.value))}
          >
            <option value={4}>4</option>
            <option value={5}>5</option>
            <option value={6}>6</option>
          </select>
        </label>
        <button className="btn-primary" onClick={() => onStart(name, total)}>
          Start Game
        </button>
      </div>
    </div>
  );
}

// ── Circle board ───────────────────────────────────────────────────────────

function cluesForPlayer(clues: ClueEntry[], playerId: string): ClueEntry[] {
  return clues
    .filter((c) => c.playerId === playerId)
    .slice()
    .sort((a, b) => a.round - b.round);
}

function CircleBoard({
  state,
  humanPlayerId,
}: {
  state: PublicGameState;
  humanPlayerId: string;
}) {
  const players = state.players;
  const n = players.length;
  const radius = 160;
  const cx = 220;
  const cy = 220;
  const vb = 440;

  return (
    <div className="board-wrapper">
      <div className="board-surface">
        <svg
          viewBox={`0 0 ${vb} ${vb}`}
          className="circle-board-svg"
          aria-hidden
        >
          {players.map((player, i) => {
            const angle = (2 * Math.PI * i) / n - Math.PI / 2;
            const x = cx + radius * Math.cos(angle);
            const y = cy + radius * Math.sin(angle);
            const isActive =
              state.phase === "clue" &&
              state.turnOrder[state.currentTurnIndex] === player.id;
            const isHuman = player.id === humanPlayerId;
            const isDone = state.phase === "done";
            const isImpostor = isDone && player.role === "impostor";

            const nodeClass = [
              "player-node",
              isActive ? "active" : "",
              isHuman ? "human" : "",
              isImpostor ? "impostor-revealed" : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <g key={player.id}>
                <circle cx={x} cy={y} r={28} className={nodeClass} />
              </g>
            );
          })}
          <text x={cx} y={cy - 14} textAnchor="middle" className="center-round">
            Round {state.round}/{state.totalRounds}
          </text>
          <text x={cx} y={cy + 10} textAnchor="middle" className="center-phase">
            {phaseLabel(state)}
          </text>
        </svg>

        {players.map((player, i) => {
          const angle = (2 * Math.PI * i) / n - Math.PI / 2;
          const x = cx + radius * Math.cos(angle);
          const y = cy + radius * Math.sin(angle);
          const isActive =
            state.phase === "clue" &&
            state.turnOrder[state.currentTurnIndex] === player.id;
          const isHuman = player.id === humanPlayerId;
          const isDone = state.phase === "done";
          const playerClues = cluesForPlayer(state.clues, player.id);

          const slotClass = [
            "player-slot",
            isActive ? "active" : "",
            isHuman ? "human" : "",
          ]
            .filter(Boolean)
            .join(" ");

          return (
            <div
              key={`slot-${player.id}`}
              className={slotClass}
              style={
                {
                  "--slot-left": `${(x / vb) * 100}%`,
                  "--slot-top": `${((y + 32) / vb) * 100}%`,
                } as CSSProperties
              }
            >
              <div className="player-slot-card">
                <div className="slot-name">{player.name}</div>
                {isDone && player.role && (
                  <div className="slot-role-emoji" aria-label={player.role}>
                    {player.role === "impostor" ? "Impostor" : "Safe"}
                  </div>
                )}
                <div className="slot-clues">
                  {playerClues.length === 0 ? (
                    <span className="slot-clue-empty">No clues yet</span>
                  ) : (
                    playerClues.map((c, idx) => (
                      <div
                        key={`${c.round}-${c.playerId}-${idx}`}
                        className="slot-clue-line"
                      >
                        R{c.round}: <em>{c.clue}</em>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function phaseLabel(state: PublicGameState): string {
  if (state.phase === "clue") return "Clue Phase";
  if (state.phase === "vote") return "Vote Phase";
  if (state.phase === "impostor_guess") return "Guess Phase";
  if (state.phase === "done") return "Game Over";
  return "";
}

// ── Role info panel ────────────────────────────────────────────────────────

function RolePanel({
  state,
  humanPlayerId,
}: {
  state: PublicGameState;
  humanPlayerId: string;
}) {
  if (state.phase === "done") return null;
  return (
    <div
      className={`role-panel ${state.humanRole === "impostor" ? "impostor-panel" : "safe-panel"}`}
    >
      {state.humanRole === "safe" ? (
        <>
          <span className="role-badge safe">Safe</span>
          <span>
            Target word: <strong>{state.humanWord}</strong>
          </span>
        </>
      ) : (
        <>
          <span className="role-badge impostor">Impostor</span>
          <span>
            Your hint: <strong>{state.humanWord}</strong>
          </span>
        </>
      )}
    </div>
  );
}

// ── Clue input ─────────────────────────────────────────────────────────────

function ClueInput({
  onSubmit,
  disabled,
}: {
  onSubmit: (clue: string) => void;
  disabled: boolean;
}) {
  const [clue, setClue] = useState("");

  function handleSubmit() {
    const word = clue.trim().split(/\s+/)[0];
    if (!word) return;
    onSubmit(word);
    setClue("");
  }

  return (
    <div className="action-panel">
      <p className="action-label">Your turn — give one clue word:</p>
      <div className="input-row">
        <input
          type="text"
          value={clue}
          onChange={(e) => setClue(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !disabled && handleSubmit()}
          placeholder="one word…"
          disabled={disabled}
          maxLength={30}
        />
        <button
          className="btn-primary"
          onClick={handleSubmit}
          disabled={disabled || !clue.trim()}
        >
          Submit
        </button>
      </div>
    </div>
  );
}

// ── Vote panel ─────────────────────────────────────────────────────────────

function VotePanel({
  state,
  humanPlayerId,
  onVote,
  disabled,
}: {
  state: PublicGameState;
  humanPlayerId: string;
  onVote: (id: string) => void;
  disabled: boolean;
}) {
  const [selected, setSelected] = useState("");
  const candidates = state.players.filter((p) => p.id !== humanPlayerId);

  return (
    <div className="action-panel">
      <p className="action-label">Vote — who is the impostor?</p>
      <div className="vote-options">
        {candidates.map((p) => (
          <button
            key={p.id}
            className={`vote-btn ${selected === p.id ? "selected" : ""}`}
            onClick={() => setSelected(p.id)}
            disabled={disabled}
          >
            {p.name}
          </button>
        ))}
      </div>
      <button
        className="btn-primary"
        disabled={disabled || !selected}
        onClick={() => onVote(selected)}
      >
        Confirm Vote
      </button>
    </div>
  );
}

// ── Impostor guess panel ───────────────────────────────────────────────────

function ImpostorGuessPanel({
  onGuess,
  disabled,
}: {
  onGuess: (word: string) => void;
  disabled: boolean;
}) {
  const [guess, setGuess] = useState("");

  return (
    <div className="action-panel impostor-panel">
      <p className="action-label">
        You were voted out! Guess the target word to win:
      </p>
      <div className="input-row">
        <input
          type="text"
          value={guess}
          onChange={(e) => setGuess(e.target.value)}
          onKeyDown={(e) =>
            e.key === "Enter" &&
            !disabled &&
            guess.trim() &&
            onGuess(guess.trim())
          }
          placeholder="guess the word…"
          disabled={disabled}
          maxLength={30}
        />
        <button
          className="btn-primary"
          disabled={disabled || !guess.trim()}
          onClick={() => onGuess(guess.trim())}
        >
          Guess
        </button>
      </div>
    </div>
  );
}

// ── LLM trace (end screen only) ────────────────────────────────────────────

function kindLabel(k: LlmLogEntry["kind"]): string {
  if (k === "clue") return "Clue";
  if (k === "vote") return "Vote";
  return "Impostor guess";
}

function LlmLogsSection({ logs }: { logs: LlmLogEntry[] }) {
  if (logs.length === 0) {
    return (
      <div className="end-section llm-logs-section">
        <h3 className="llm-logs-heading">LLM trace</h3>
        <p className="llm-logs-empty">
          No LLM calls were recorded for this game.
        </p>
      </div>
    );
  }

  return (
    <details className="end-section llm-logs-section" open>
      <summary className="llm-logs-summary">
        LLM trace — {logs.length} OpenAI call{logs.length !== 1 ? "s" : ""}
      </summary>
      <p className="llm-logs-hint">
        Every prompt sent to the model and each raw response (including
        retries).
      </p>
      <ol className="llm-logs-list">
        {logs.map((entry, i) => (
          <li key={i} className="llm-log-entry">
            <div className="llm-log-meta">
              <span className="llm-log-kind">{kindLabel(entry.kind)}</span>
              <span className="llm-log-label">{entry.label}</span>
              <span className="llm-log-retry">#{entry.attempt}</span>
            </div>
            <div className="llm-log-block">
              <span className="llm-log-caption">Prompt</span>
              <pre className="llm-log-pre">{entry.prompt}</pre>
            </div>
            <div className="llm-log-block">
              <span className="llm-log-caption">Output</span>
              <pre className="llm-log-pre">{entry.output}</pre>
            </div>
          </li>
        ))}
      </ol>
    </details>
  );
}

// ── Embeddings analysis (end screen only) ─────────────────────────────────

function EmbeddingsSection({ state }: { state: PublicGameState }) {
  if (state.embeddingsAnalysisError) {
    return (
      <div className="end-section">
        <h3>Embeddings Analysis</h3>
        <p className="embeddings-fallback">{state.embeddingsAnalysisError}</p>
      </div>
    );
  }

  const a = state.embeddingsAnalysis;
  if (!a) return null;

  return (
    <div className="end-section">
      <h3>Embeddings Analysis</h3>
      <p className="embeddings-intro">
        Target word (normalized): <strong>{a.targetWord}</strong>. Each clue is embedded with
        OpenAI <code>text-embedding-3-small</code>; cosine similarity vs the target embedding is
        shown (comparison only — does not affect gameplay).
      </p>

      <h4 className="embeddings-subheading">Clues vs target</h4>
      <table className="embeddings-table">
        <thead>
          <tr>
            <th>Round</th>
            <th>Player</th>
            <th>Clue</th>
            <th>Cosine similarity</th>
          </tr>
        </thead>
        <tbody>
          {a.clueAnalyses.map((row, i) => (
            <tr key={i}>
              <td>{row.round}</td>
              <td>{row.playerName}</td>
              <td>{row.clue}</td>
              <td>
                {row.cosineSimilarity === null ? "—" : row.cosineSimilarity}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h4 className="embeddings-subheading">Per player</h4>
      <p className="embeddings-note">
        Clue count is the number of that player&apos;s clues that produced a valid embedding (totals
        and averages use only those).
      </p>
      <table className="embeddings-table">
        <thead>
          <tr>
            <th>Player</th>
            <th>Clue count</th>
            <th>Total cosine</th>
            <th>Average cosine</th>
          </tr>
        </thead>
        <tbody>
          {a.playerSummaries.map((row) => (
            <tr key={row.playerId}>
              <td>{row.playerName}</td>
              <td>{row.clueCount}</td>
              <td>{row.totalCosineSimilarity}</td>
              <td>{row.averageCosineSimilarity}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="embeddings-prediction">
        <strong>Embeddings-based impostor candidate:</strong>{" "}
        {a.predictedImpostorPlayerName ?? "— (insufficient data)"}
      </p>
    </div>
  );
}

// ── End screen ─────────────────────────────────────────────────────────────

function EndScreen({
  state,
  humanPlayerId,
  onNewGame,
}: {
  state: PublicGameState;
  humanPlayerId: string;
  onNewGame: () => void;
}) {
  const impostorPlayer = state.players.find((p) => p.id === state.impostorId);
  const humanIsImpostor = humanPlayerId === state.impostorId;

  // Group clues by round
  const byRound: Record<number, typeof state.clues> = {};
  for (const c of state.clues) {
    if (!byRound[c.round]) byRound[c.round] = [];
    byRound[c.round].push(c);
  }

  function playerName(id: string) {
    return state.players.find((p) => p.id === id)?.name ?? id;
  }

  return (
    <div className="end-screen">
      <div
        className={`winner-banner ${state.winner === "impostor" ? "impostor-win" : "safe-win"}`}
      >
        {state.winner === "impostor"
          ? humanIsImpostor
            ? "🎉 You Win! Impostor wins!"
            : `🕵️ Impostor Wins!`
          : humanIsImpostor
            ? "😔 Safe Players Win!"
            : "🎉 Safe Players Win!"}
      </div>

      <div className="end-info">
        <p>
          <strong>Target word:</strong> {state.targetWord}
        </p>
        <p>
          <strong>Impostor:</strong> {impostorPlayer?.name ?? "?"}
          {humanIsImpostor && " (you)"}
        </p>
        {state.finalGuessedWord && (
          <p>
            <strong>Impostor guessed:</strong> {state.finalGuessedWord}{" "}
            {state.finalGuessedWord.toLowerCase() ===
            state.targetWord?.toLowerCase()
              ? "✅ Correct!"
              : "❌ Wrong!"}
          </p>
        )}
      </div>

      <div className="end-section">
        <h3>All Clues</h3>
        {Object.entries(byRound).map(([round, clues]) => (
          <div key={round} className="round-clues">
            <strong>Round {round}</strong>
            <ul>
              {clues.map((c, i) => (
                <li key={i}>
                  <span className="clue-player">{playerName(c.playerId)}</span>:{" "}
                  <em>{c.clue}</em>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="end-section">
        <h3>Votes</h3>
        <ul>
          {state.votes.map((v, i) => (
            <li key={i}>
              <span className="clue-player">{playerName(v.voterId)}</span> →{" "}
              {playerName(v.votedForPlayerId)}
            </li>
          ))}
        </ul>
      </div>

      <LlmLogsSection logs={state.llmLogs ?? []} />

      <EmbeddingsSection state={state} />

      <button className="btn-primary new-game-btn" onClick={onNewGame}>
        New Game
      </button>
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────

export default function Home() {
  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [humanPlayerId, setHumanPlayerId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function callApi(body: object): Promise<PublicGameState | null> {
    setLoading(true);
    setError(null);
    try {
      const res = await api(body);
      if (!res.ok) {
        setError(res.error ?? "Unknown error");
        return null;
      }
      if (res.state) setGameState(res.state);
      if (res.humanPlayerId) setHumanPlayerId(res.humanPlayerId);
      return res.state ?? null;
    } catch (e) {
      setError(String(e));
      return null;
    } finally {
      setLoading(false);
    }
  }

  async function handleStart(name: string, total: number) {
    await callApi({
      action: "start_game",
      humanName: name,
      totalPlayers: total,
    });
  }

  async function handleHumanClue(clue: string) {
    if (!gameState) return;
    await callApi({
      action: "submit_human_clue",
      gameId: gameState.gameId,
      humanPlayerId,
      clue,
    });
  }

  async function handleVote(votedForPlayerId: string) {
    if (!gameState) return;
    await callApi({
      action: "submit_vote",
      gameId: gameState.gameId,
      humanPlayerId,
      votedForPlayerId,
    });
  }

  async function handleImpostorGuess(guessedWord: string) {
    if (!gameState) return;
    await callApi({
      action: "submit_impostor_guess",
      gameId: gameState.gameId,
      humanPlayerId,
      guessedWord,
    });
  }

  async function handleNewGame() {
    if (gameState) {
      // Best-effort delete; ignore errors
      await fetch("/api/game", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset", gameId: gameState.gameId }),
      }).catch(() => {});
    }
    setGameState(null);
    setHumanPlayerId("");
    setError(null);
  }

  // Auto-advance LLM turns during clue phase
  const advanceLlm = useCallback(async () => {
    if (!gameState || gameState.phase !== "clue" || loading) return;
    const currentId = gameState.turnOrder[gameState.currentTurnIndex];
    const currentPlayer = gameState.players.find((p) => p.id === currentId);
    if (!currentPlayer || currentPlayer.isHuman) return;

    const next = await callApi({
      action: "advance",
      gameId: gameState.gameId,
      humanPlayerId,
    });
    // Keep calling if still an LLM turn (useEffect will re-trigger via state update)
    void next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState, humanPlayerId, loading]);

  useEffect(() => {
    if (!gameState || gameState.phase !== "clue" || loading) return;
    const currentId = gameState.turnOrder[gameState.currentTurnIndex];
    const currentPlayer = gameState.players.find((p) => p.id === currentId);
    if (!currentPlayer?.isHuman) {
      const timer = setTimeout(advanceLlm, 600);
      return () => clearTimeout(timer);
    }
  }, [gameState, advanceLlm, loading]);

  // ── Render ────────────────────────────────────────────────────────────────

  if (!gameState) {
    return (
      <main className="main">
        <SetupScreen onStart={handleStart} />
        {loading && <p className="status-msg">Setting up game…</p>}
        {error && <p className="error-msg">{error}</p>}
      </main>
    );
  }

  if (gameState.phase === "done") {
    return (
      <main className="main">
        <EndScreen
          state={gameState}
          humanPlayerId={humanPlayerId}
          onNewGame={handleNewGame}
        />
      </main>
    );
  }

  const currentId = gameState.turnOrder[gameState.currentTurnIndex];
  const isHumanTurn = gameState.phase === "clue" && currentId === humanPlayerId;
  const isLlmTurn = gameState.phase === "clue" && currentId !== humanPlayerId;
  const currentPlayerName =
    gameState.players.find((p) => p.id === currentId)?.name ?? "";

  return (
    <main className="main">
      <div className="game-layout">
        <CircleBoard state={gameState} humanPlayerId={humanPlayerId} />

        <div className="side-panel">
          <RolePanel state={gameState} humanPlayerId={humanPlayerId} />

          {isHumanTurn && (
            <ClueInput onSubmit={handleHumanClue} disabled={loading} />
          )}

          {isLlmTurn && (
            <div className="action-panel thinking-panel">
              <p className="thinking-text">
                {loading
                  ? `${currentPlayerName} is thinking…`
                  : `Waiting for ${currentPlayerName}…`}
              </p>
            </div>
          )}

          {gameState.phase === "vote" && (
            <VotePanel
              state={gameState}
              humanPlayerId={humanPlayerId}
              onVote={handleVote}
              disabled={loading}
            />
          )}

          {gameState.phase === "impostor_guess" && (
            <ImpostorGuessPanel
              onGuess={handleImpostorGuess}
              disabled={loading}
            />
          )}

          {error && <p className="error-msg">{error}</p>}

          <button className="btn-ghost new-game-inline" onClick={handleNewGame}>
            New Game
          </button>
        </div>
      </div>
    </main>
  );
}
