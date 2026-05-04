import type { ClueEntry } from "./types";

const RULES = `You are playing "Imposter Word Game". There is one secret target word.
Most players are "safe" and know the exact target word. One player is the "impostor" and only knows a broad hint/category.
Each player gives one clue word per round (3 rounds total). After 3 rounds, players vote for who they think the impostor is.
If the impostor is voted out, they get one chance to guess the target word. If correct, the impostor wins. Otherwise, safe players win.
If the impostor is NOT voted out, the impostor wins automatically.`;

function formatClueHistory(clues: ClueEntry[], playerNames: Record<string, string>): string {
  if (clues.length === 0) return "No clues given yet.";
  const grouped: Record<number, string[]> = {};
  for (const c of clues) {
    if (!grouped[c.round]) grouped[c.round] = [];
    grouped[c.round].push(`  ${playerNames[c.playerId] ?? c.playerId}: "${c.clue}"`);
  }
  return Object.entries(grouped)
    .map(([r, lines]) => `Round ${r}:\n${lines.join("\n")}`)
    .join("\n");
}

export function buildSafeCluePrompt(
  round: number,
  totalRounds: number,
  targetWord: string,
  playerName: string,
  clues: ClueEntry[],
  playerNames: Record<string, string>
): string {
  return `${RULES}

CURRENT ROUND: ${round} of ${totalRounds}
YOUR ROLE: Safe player
YOUR TARGET WORD: "${targetWord}"

CLUE HISTORY SO FAR:
${formatClueHistory(clues, playerNames)}

YOUR TASK:
You are ${playerName}. Give exactly ONE word as your clue that hints at the target word without saying it directly.
Be helpful to other safe players but not too obvious. Do NOT say the target word itself.

Respond with ONLY valid JSON in this exact format:
{"clue":"oneword","reasoning":"short explanation"}`;
}

export function buildImpostorCluePrompt(
  round: number,
  totalRounds: number,
  hint: string,
  playerName: string,
  clues: ClueEntry[],
  playerNames: Record<string, string>
): string {
  return `${RULES}

CURRENT ROUND: ${round} of ${totalRounds}
YOUR ROLE: Impostor
YOUR HINT (broad category only, NOT the target word): "${hint}"

CLUE HISTORY SO FAR:
${formatClueHistory(clues, playerNames)}

YOUR TASK:
You are ${playerName}. You do NOT know the exact target word — only the broad category hint above.
Give exactly ONE word as your clue that sounds plausible and blends in with the other clues.
Try not to be too vague or too specific. Blend in to avoid suspicion.

Respond with ONLY valid JSON in this exact format:
{"clue":"oneword","reasoning":"short explanation"}`;
}

export function buildVotePrompt(
  round: number,
  playerName: string,
  role: "safe" | "impostor",
  targetWord: string | undefined,
  hint: string | undefined,
  clues: ClueEntry[],
  playerNames: Record<string, string>,
  candidates: Array<{ id: string; name: string }>
): string {
  const privateInfo =
    role === "safe"
      ? `YOUR ROLE: Safe player. Target word: "${targetWord}".`
      : `YOUR ROLE: Impostor. Your hint: "${hint}". You do NOT know the exact target word.`;

  const candidateList = candidates.map((c) => `  id="${c.id}" name="${c.name}"`).join("\n");

  return `${RULES}

ALL 3 ROUNDS COMPLETED.
${privateInfo}

CLUE HISTORY:
${formatClueHistory(clues, playerNames)}

YOUR TASK:
You are ${playerName}. Vote for the player you think is the impostor.
Look for vague, suspicious, or inconsistent clues. You cannot vote for yourself.

CANDIDATES (vote for exactly one):
${candidateList}

Respond with ONLY valid JSON in this exact format:
{"votePlayerId":"<player id from the list above>","reasoning":"short explanation"}`;
}

export function buildImpostorGuessPrompt(
  hint: string,
  playerName: string,
  clues: ClueEntry[],
  playerNames: Record<string, string>
): string {
  return `${RULES}

YOU ARE THE IMPOSTOR and you were voted out!
YOUR HINT (broad category): "${hint}"
You have ONE chance to guess the exact target word.

CLUE HISTORY (use this to infer the word):
${formatClueHistory(clues, playerNames)}

YOUR TASK:
You are ${playerName}. Based on all the clues given by safe players, guess the exact target word.

Respond with ONLY valid JSON in this exact format:
{"guessedWord":"word","reasoning":"short explanation"}`;
}
