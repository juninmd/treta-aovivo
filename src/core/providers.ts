import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { EmbeddingModel, LanguageModel, TranscriptionModel } from "ai";
import { keyIsPrivate } from "./endpoints";

export type FetchFn = typeof globalThis.fetch;

export const PRESETS = {
  ollama: { label: "Ollama (local)", baseURL: "http://localhost:11434/v1", needsKey: false },
  litellm: { label: "LiteLLM proxy", baseURL: "http://localhost:4000/v1", needsKey: false },
  openrouter: { label: "OpenRouter", baseURL: "https://openrouter.ai/api/v1", needsKey: true },
  openai: { label: "OpenAI", baseURL: "https://api.openai.com/v1", needsKey: true },
  groq: { label: "Groq", baseURL: "https://api.groq.com/openai/v1", needsKey: true },
  parakeet: { label: "Parakeet no app (CPU, sem servidor)", baseURL: "", needsKey: false },
  whisperLocal: { label: "Whisper local (tools/whisper-server)", baseURL: "http://127.0.0.1:8765/v1", needsKey: false },
  custom: { label: "Personalizado", baseURL: "", needsKey: false },
} as const;
export type PresetId = keyof typeof PRESETS;

/** Presets offered by the settings dialog: chat models and speech recognition. */
export const CHAT_PRESETS: readonly PresetId[] = ["ollama", "litellm", "openrouter", "openai", "groq", "custom"];
export const ASR_PRESETS: readonly PresetId[] = ["parakeet", "whisperLocal", "groq", "openai", "litellm", "custom"];

/** Presets transcribed by the voice engine itself, by model id (`models::ASR_MODELS` in Rust). */
const ENGINE_ASR: Partial<Record<PresetId, string>> = { parakeet: "parakeet-tdt-v3" };

/** The in-engine recognizer for this endpoint, or undefined when the app transcribes over HTTP. */
export const engineAsrModel = (ep: Pick<Endpoint, "preset">): string | undefined => ENGINE_ASR[ep.preset];

export const REASONING = ["default", "none", "low", "medium", "high"] as const;
export type Reasoning = (typeof REASONING)[number];

export interface Endpoint {
  preset: PresetId;
  baseURL: string;
  model: string;
  apiKey?: string;
  /** Sent as reasoning_effort; "none" keeps thinking models fast enough for live use. */
  reasoning?: Reasoning;
}

/** Thinking models (qwen3.x, gpt-oss…) on Ollama spend minutes per call unless told not to. */
export const defaultReasoning = (preset: PresetId): Reasoning => (preset === "ollama" ? "none" : "default");

/**
 * The endpoint after picking another provider. A key belongs to the host it was typed for:
 * the new host gets the key known for it (`keys`, by base URL) or none, never the previous one's.
 */
export function withPreset(ep: Endpoint, preset: PresetId, keys: ReadonlyMap<string, string> = new Map()): Endpoint {
  const baseURL = PRESETS[preset].baseURL || ep.baseURL;
  const apiKey = baseURL === ep.baseURL ? ep.apiKey : (keys.get(baseURL) ?? "");
  return { ...ep, preset, baseURL, apiKey, model: "", reasoning: undefined };
}

/** Host shown next to the key field, or "" while the URL is not usable yet. */
export function endpointHost(baseURL: string): string {
  try {
    return new URL(normalizeBaseURL(baseURL)).host;
  } catch {
    return "";
  }
}

export function normalizeBaseURL(url: string): string {
  const u = new URL(url.trim());
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("A URL precisa começar com http:// ou https://");
  return u.toString().replace(/\/+$/, "");
}

/** Lists model ids from an OpenAI-compatible GET /models. The key is left out of plain http to another machine. */
export async function listModels(ep: Pick<Endpoint, "baseURL" | "apiKey">, fetchFn: FetchFn = fetch, signal?: AbortSignal): Promise<string[]> {
  const res = await fetchFn(`${normalizeBaseURL(ep.baseURL)}/models`, {
    headers: ep.apiKey && keyIsPrivate(ep.baseURL) ? { Authorization: `Bearer ${ep.apiKey}` } : {},
    signal,
  });
  if (!res.ok) throw new Error(`GET /models respondeu ${res.status}`);
  const body = (await res.json()) as { data?: { id?: unknown }[] };
  const ids = (body.data ?? []).map((m) => m.id).filter((id): id is string => typeof id === "string");
  return [...new Set(ids)].sort((a, b) => a.localeCompare(b));
}

export function languageModel(ep: Endpoint, fetchFn: FetchFn = fetch): LanguageModel {
  if (!ep.model) throw new Error("Escolha um modelo de LLM nas configurações");
  const effort = ep.reasoning ?? defaultReasoning(ep.preset);
  return createOpenAICompatible({
    name: ep.preset,
    baseURL: normalizeBaseURL(ep.baseURL),
    apiKey: ep.apiKey || undefined,
    fetch: fetchFn,
    supportsStructuredOutputs: true,
    transformRequestBody: (body) => (effort && effort !== "default" ? { ...body, reasoning_effort: effort } : body),
  }).chatModel(ep.model);
}

/** Embeddings from the same OpenAI-compatible endpoint (Ollama, OpenAI, LiteLLM…), POST /embeddings. */
export function embeddingModel(ep: Endpoint, fetchFn: FetchFn = fetch): EmbeddingModel {
  return createOpenAICompatible({ name: ep.preset, baseURL: normalizeBaseURL(ep.baseURL), apiKey: ep.apiKey || undefined, fetch: fetchFn }).embeddingModel(ep.model);
}

export function transcriptionModel(ep: Endpoint, fetchFn: FetchFn = fetch): TranscriptionModel {
  if (!ep.model) throw new Error("Escolha um modelo de transcrição nas configurações");
  // The OpenAI provider implements /audio/transcriptions; any compatible server works with a baseURL.
  return createOpenAI({ baseURL: normalizeBaseURL(ep.baseURL), apiKey: ep.apiKey || "not-needed", fetch: fetchFn }).transcription(ep.model);
}
