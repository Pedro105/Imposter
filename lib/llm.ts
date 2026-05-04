import OpenAI from "openai";
import type { LlmLogEntry, LlmLogKind } from "./types";

let _client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!_client) {
    _client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return _client;
}

function getModel(): string {
  return process.env.OPENAI_MODEL ?? "gpt-4o-mini";
}

async function callOnce(prompt: string): Promise<{
  raw: string;
  parsed: Record<string, unknown>;
}> {
  const client = getClient();
  const response = await client.chat.completions.create({
    model: getModel(),
    messages: [{ role: "user", content: prompt }],
    temperature: 0.7,
    response_format: { type: "json_object" },
  });
  const text = response.choices[0]?.message?.content ?? "{}";
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    parsed = {};
  }
  return { raw: text, parsed };
}

function pushLog(
  logs: LlmLogEntry[],
  entry: Omit<LlmLogEntry, "attempt"> & { attempt: number }
): void {
  logs.push(entry);
}

async function callWithRetry(
  prompt: string,
  logs: LlmLogEntry[],
  kind: LlmLogKind,
  label: string
): Promise<Record<string, unknown>> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { raw, parsed } = await callOnce(prompt);
      pushLog(logs, { kind, label, prompt, output: raw, attempt });
      return parsed;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      pushLog(logs, {
        kind,
        label,
        prompt,
        output: `[API error] ${msg}`,
        attempt,
      });
      if (attempt === 2) return {};
    }
  }
  return {};
}

function firstWord(s: string): string {
  return s.trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z]/g, "");
}

export async function getClue(
  prompt: string,
  logs: LlmLogEntry[],
  label: string,
  fallback = "thing"
): Promise<string> {
  const raw = await callWithRetry(prompt, logs, "clue", label);
  const clue = typeof raw?.clue === "string" ? firstWord(raw.clue) : "";
  return clue.length > 0 ? clue : fallback;
}

export async function getVote(
  prompt: string,
  validIds: string[],
  fallbackId: string,
  logs: LlmLogEntry[],
  label: string
): Promise<string> {
  const raw = await callWithRetry(prompt, logs, "vote", label);
  const voted = typeof raw?.votePlayerId === "string" ? raw.votePlayerId : "";
  return validIds.includes(voted) ? voted : fallbackId;
}

export async function getImpostorGuess(
  prompt: string,
  logs: LlmLogEntry[],
  label: string
): Promise<string> {
  const raw = await callWithRetry(prompt, logs, "impostor_guess", label);
  const guess =
    typeof raw?.guessedWord === "string" ? firstWord(raw.guessedWord) : "";
  return guess.length > 0 ? guess : "unknown";
}
