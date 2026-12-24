import { ASR_PRESETS, CHAT_PRESETS, engineAsrModel, PRESETS, REASONING, type Endpoint, type PresetId, type Reasoning } from "../core/providers";
import type { SearchSettings } from "../core/search";
import { secrets, type SourceSpec, type VoiceConfig } from "../platform/tauri";

export interface Settings {
  llm: Endpoint;
  asr: Endpoint & { language: string };
  search: { provider: SearchSettings["provider"]; googleKey: string; googleCx: string; serperKey: string };
  voice: VoiceConfig;
  source: SourceSpec;
  /** Embedding model on the LLM endpoint (e.g. granite-embedding:278m on Ollama); empty turns paraphrase detection off. */
  embedModel: string;
  /** Read name captions on screen with the LLM (needs a model that accepts images). */
  readCaptions: boolean;
  /** Who is expected in the debate, separated by ";" or ","; helps name the voices. */
  participants: string;
}

export const DEFAULT_SETTINGS: Settings = {
  llm: { preset: "ollama", baseURL: "http://localhost:11434/v1", model: "" },
  // Runs in the engine on the CPU: works without the Python server or a GPU.
  asr: { preset: "parakeet", baseURL: "", model: "", language: "pt" },
  search: { provider: "duckduckgo", googleKey: "", googleCx: "", serperKey: "" },
  voice: { voiceModel: "3dspeaker-campplus", threshold: 0.55, maxSpeakers: 4, captureFaces: true },
  source: { kind: "url", url: "", speed: 1 },
  participants: "",
  embedModel: "",
  readCaptions: true,
};

const STORE_KEY = "treta.settings.v1";
// Secrets go to the OS credential store; everything else is plain preferences.
const SECRET_KEYS = { llmKey: "llm.apiKey", asrKey: "asr.apiKey", googleKey: "search.googleKey", serperKey: "search.serperKey" } as const;

// Last value known to be in the credential store, per key. saveSettings runs on every
// keystroke of any field; only secrets that actually changed cost an IPC write.
const persistedSecrets = new Map<string, string>();

async function writeSecret(key: string, value: string): Promise<void> {
  if (persistedSecrets.get(key) === value) return;
  await secrets.set(key, value);
  persistedSecrets.set(key, value);
}

type Stored = Omit<Settings, "llm" | "asr" | "search"> & {
  llm: Omit<Endpoint, "apiKey">;
  asr: Omit<Settings["asr"], "apiKey">;
  search: Pick<Settings["search"], "provider" | "googleCx">;
};

const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const text = (v: unknown, fallback: string): string => (typeof v === "string" ? v : fallback);

function loadEndpoint(raw: unknown, allowed: readonly PresetId[], fallback: Endpoint): Endpoint {
  const r = record(raw);
  const preset = typeof r.preset === "string" && (allowed as readonly string[]).includes(r.preset) ? (r.preset as PresetId) : fallback.preset;
  const endpoint: Endpoint = {
    preset,
    baseURL: text(r.baseURL, PRESETS[preset].baseURL || fallback.baseURL),
    model: text(r.model, ""),
  };
  if (REASONING.includes(r.reasoning as Reasoning)) endpoint.reasoning = r.reasoning as Reasoning;
  return endpoint;
}

function loadSource(raw: unknown): SourceSpec {
  const r = record(raw);
  const speed = typeof r.speed === "number" && Number.isFinite(r.speed) && r.speed >= 0.25 && r.speed <= 8 ? r.speed : 1;
  if (r.kind === "file") return { kind: "file", path: text(r.path, ""), speed };
  if (r.kind === "mic") return { kind: "mic" };
  if (r.kind === "system") return { kind: "system" };
  if (r.kind === "url") return { kind: "url", url: text(r.url, ""), speed };
  return { ...DEFAULT_SETTINGS.source } as SourceSpec;
}

function loadVoice(raw: unknown): VoiceConfig {
  const r = record(raw);
  const d = DEFAULT_SETTINGS.voice;
  const threshold = typeof r.threshold === "number" && Number.isFinite(r.threshold) && r.threshold >= 0.3 && r.threshold <= 0.9 ? r.threshold : d.threshold;
  const maxSpeakers = typeof r.maxSpeakers === "number" && Number.isInteger(r.maxSpeakers) && r.maxSpeakers >= 2 && r.maxSpeakers <= 8 ? r.maxSpeakers : d.maxSpeakers;
  return {
    voiceModel: text(r.voiceModel, d.voiceModel),
    threshold,
    maxSpeakers,
    captureFaces: typeof r.captureFaces === "boolean" ? r.captureFaces : d.captureFaces,
  };
}

export async function loadSettings(): Promise<Settings> {
  let stored: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}");
    // "null" or a non-object would throw below and lock the app out of its own settings.
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) stored = parsed as Record<string, unknown>;
  } catch {
    stored = {};
  }
  const asrRaw = record(stored.asr);
  const searchRaw = record(stored.search);
  const provider = searchRaw.provider === "google" || searchRaw.provider === "serper" || searchRaw.provider === "duckduckgo" ? searchRaw.provider : DEFAULT_SETTINGS.search.provider;
  const s: Settings = {
    llm: loadEndpoint(stored.llm, CHAT_PRESETS, DEFAULT_SETTINGS.llm),
    asr: { ...loadEndpoint(stored.asr, ASR_PRESETS, DEFAULT_SETTINGS.asr), language: text(asrRaw.language, DEFAULT_SETTINGS.asr.language) },
    search: { provider, googleKey: "", googleCx: text(searchRaw.googleCx, ""), serperKey: "" },
    voice: loadVoice(stored.voice),
    source: loadSource(stored.source),
    participants: text(stored.participants, ""),
    embedModel: text(stored.embedModel, ""),
    readCaptions: typeof stored.readCaptions === "boolean" ? stored.readCaptions : DEFAULT_SETTINGS.readCaptions,
  };
  const [llmKey, asrKey, googleKey, serperKey] = await Promise.all(
    Object.values(SECRET_KEYS).map((k) =>
      secrets.get(k).then(
        (value) => {
          persistedSecrets.set(k, value ?? "");
          return value;
        },
        () => null,
      ),
    ),
  );
  s.llm.apiKey = llmKey ?? "";
  s.asr.apiKey = asrKey ?? "";
  s.search.googleKey = googleKey ?? "";
  s.search.serperKey = serperKey ?? "";
  return s;
}

export async function saveSettings(s: Settings): Promise<void> {
  const stored: Stored = {
    llm: { preset: s.llm.preset, baseURL: s.llm.baseURL, model: s.llm.model, reasoning: s.llm.reasoning },
    asr: { preset: s.asr.preset, baseURL: s.asr.baseURL, model: s.asr.model, language: s.asr.language },
    search: { provider: s.search.provider, googleCx: s.search.googleCx },
    voice: s.voice,
    source: s.source,
    participants: s.participants,
    embedModel: s.embedModel,
    readCaptions: s.readCaptions,
  };
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(stored));
  } catch {
    // Preferences are a convenience; secrets below are what must persist.
  }
  await Promise.all([
    writeSecret(SECRET_KEYS.llmKey, s.llm.apiKey ?? ""),
    writeSecret(SECRET_KEYS.asrKey, s.asr.apiKey ?? ""),
    writeSecret(SECRET_KEYS.googleKey, s.search.googleKey),
    writeSecret(SECRET_KEYS.serperKey, s.search.serperKey),
  ]);
}

export type SettingsField = "llm.baseURL" | "asr.baseURL" | "search.googleKey" | "search.googleCx" | "search.serperKey";
export interface SettingsProblem {
  field: SettingsField;
  message: string;
}

/** Hosts the app may call over plain http: the same list as `http:default` in src-tauri/capabilities/default.json. */
const HTTP_HOSTS = ["localhost", "127.0.0.1"];

function baseURLProblem(url: string): string | undefined {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return "Informe o endereço completo, por exemplo https://api.exemplo.com/v1.";
  }
  if (u.protocol === "https:" || (u.protocol === "http:" && HTTP_HOSTS.includes(u.hostname))) return undefined;
  return "Use https:// ou um endereço desta máquina (http://localhost ou http://127.0.0.1).";
}

/** What would only fail later, on Iniciar; an empty list means the settings can be saved. */
export function validateSettings(s: Pick<Settings, "llm" | "asr" | "search">): SettingsProblem[] {
  const problems: SettingsProblem[] = [];
  const add = (field: SettingsField, message: string | undefined) => {
    if (message) problems.push({ field, message });
  };
  add("llm.baseURL", baseURLProblem(s.llm.baseURL));
  // The in-engine recognizer has no server to reach.
  if (!engineAsrModel(s.asr)) add("asr.baseURL", baseURLProblem(s.asr.baseURL));
  if (s.search.provider === "google") {
    if (!s.search.googleKey.trim()) add("search.googleKey", "O Google Custom Search precisa de uma API key.");
    if (!s.search.googleCx.trim()) add("search.googleCx", "Informe o ID do mecanismo de busca (cx).");
  }
  if (s.search.provider === "serper" && !s.search.serperKey.trim()) add("search.serperKey", "O Serper precisa de uma API key.");
  return problems;
}

export function searchSettings(s: Settings["search"]): SearchSettings {
  if (s.provider === "google") return { provider: "google", apiKey: s.googleKey, cx: s.googleCx };
  if (s.provider === "serper") return { provider: "serper", apiKey: s.serperKey };
  return { provider: "duckduckgo" };
}

export const participantList = (raw: string): string[] =>
  raw
    .split(/[;,\n]/)
    .map((p) => p.trim())
    .filter(Boolean);
