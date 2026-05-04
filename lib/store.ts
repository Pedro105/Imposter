import type { ServerGameState } from "./types";

const store = new Map<string, ServerGameState>();

export function saveGame(game: ServerGameState): void {
  store.set(game.gameId, game);
}

export function getGame(gameId: string): ServerGameState | undefined {
  return store.get(gameId);
}

export function deleteGame(gameId: string): void {
  store.delete(gameId);
}
