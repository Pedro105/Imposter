# Imposter Word Game

A minimal social deduction word game where you and LLM-controlled players each give one-word clues about a secret target word — while one player (the impostor) only knows a broad hint and tries to blend in.

## Setup

1. Clone or open the project folder.
2. Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
3. Add your OpenAI API key to `.env.local`:
   ```
   OPENAI_API_KEY=sk-...
   OPENAI_MODEL=gpt-4o-mini              # optional, default gpt-4o-mini
   OPENAI_EMBEDDING_MODEL=text-embedding-3-small   # optional, same default if omitted
   ```
4. Install dependencies (already done if you ran the initializer):
   ```bash
   npm install
   ```

## Running locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## How to play

1. Enter your name and choose total players (4–6).
2. You are assigned either the **safe** role (you see the target word) or the **impostor** role (you see only a broad hint/category).
3. Each round every player gives exactly one clue word. LLM players act automatically.
4. After 3 rounds, vote for who you think the impostor is.
5. If the impostor is voted out, they get one chance to guess the target word. Correct → impostor wins. Wrong → safe players win.
6. If the impostor is NOT voted out, the impostor wins.

## Architecture

```
app/
  page.tsx           # Single-page React UI (setup, game board, end screen)
  layout.tsx         # Minimal HTML shell
  globals.css        # All styling — no Tailwind
  api/
    game/
      route.ts       # Single POST route handling all game actions

lib/
  types.ts           # TypeScript types (shared between server & client)
  store.ts           # In-memory Map<gameId, ServerGameState>
  game.ts            # All game logic helpers
  prompts.ts         # Stateless LLM prompt builders
  llm.ts             # OpenAI API wrapper (clue / vote / guess)
  embeddings.ts      # End-of-game embeddings + cosine similarity vs target word
```

## State & persistence

- **All game state lives in server memory only** while a game is active.
- No database, no localStorage, no cookies, no file writes.
- Refreshing the page loses the current game (by design).
- When a game ends or the user clicks "New Game", the server-side state is **immediately deleted** from memory.
- Ended/reset game state is never persisted anywhere.

## LLM calls

Every LLM turn is a **fresh, stateless prompt** containing:
- Game rules
- Current round number
- Full public clue history so far
- The acting player's role and private info only

No chat history is maintained between turns.

## End-of-game embeddings analysis

After a game ends, the server runs a **separate, optional analysis** (same `OPENAI_API_KEY`, model `text-embedding-3-small` unless `OPENAI_EMBEDDING_MODEL` is set):

- The target word and each clue word are embedded (trimmed, lowercased).
- **Cosine similarity** between each clue embedding and the target embedding is computed in TypeScript.
- The UI shows each clue’s similarity, plus per-player **total** and **average** cosine similarity (only over clues that embedded successfully).
- The player with the **lowest average** cosine similarity is labeled the **embeddings-based impostor candidate** (for comparison / grading only — **it does not change** roles, votes, or winners).

If embedding fails entirely, the end screen shows a short message instead of crashing.
