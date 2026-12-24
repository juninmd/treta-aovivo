import { afterEach, describe, expect, it, vi } from "vitest";
import capability from "../../src-tauri/capabilities/default.json";

vi.mock("../platform/tauri", () => ({ secrets: { get: vi.fn(async () => null), set: vi.fn(async () => {}) } }));

const { DEFAULT_SETTINGS, loadSettings, saveSettings, validateSettings } = await import("./settings");
const { secrets } = await import("../platform/tauri");

const withStored = (raw: string | null) => {
  vi.stubGlobal("localStorage", { getItem: () => raw, setItem: () => {} });
};

afterEach(() => vi.unstubAllGlobals());

describe("loadSettings", () => {
  it.each(["null", "42", '"texto"', "[1,2]", "{quebrado"])("falls back to defaults when the stored value is %s", async (raw) => {
    withStored(raw);
    const s = await loadSettings();
    expect(s.llm.baseURL).toBe(DEFAULT_SETTINGS.llm.baseURL);
    expect(s.voice).toEqual(DEFAULT_SETTINGS.voice);
    expect(s.participants).toBe("");
  });

  it("keeps valid stored preferences", async () => {
    withStored(JSON.stringify({ llm: { preset: "ollama", baseURL: "http://x:1/v1", model: "m" }, participants: "Ana; Bia" }));
    const s = await loadSettings();
    expect(s.llm.baseURL).toBe("http://x:1/v1");
    expect(s.participants).toBe("Ana; Bia");
  });

  it("repairs partial or invalid nested settings instead of breaking the app", async () => {
    withStored(
      JSON.stringify({
        llm: { preset: "removed", model: 42 },
        asr: { preset: "nope", language: 7 },
        search: { provider: "bing" },
        voice: { threshold: "0.9", maxSpeakers: -1, captureFaces: "yes" },
        source: { kind: "url" },
      }),
    );
    const s = await loadSettings();
    expect(s.llm).toMatchObject({ preset: "ollama", model: "", baseURL: DEFAULT_SETTINGS.llm.baseURL });
    expect(s.asr).toMatchObject({ preset: "parakeet", language: "pt", baseURL: "" });
    expect(s.search.provider).toBe("duckduckgo");
    expect(s.voice).toEqual(DEFAULT_SETTINGS.voice);
    expect(s.source).toEqual({ kind: "url", url: "", speed: 1 });
  });

  it("keeps a valid nested source and fills only its missing fields", async () => {
    withStored(JSON.stringify({ source: { kind: "file", path: "C:\\videos\\debate.mp4", speed: 2 } }));
    expect((await loadSettings()).source).toEqual({ kind: "file", path: "C:\\videos\\debate.mp4", speed: 2 });
    withStored(JSON.stringify({ source: { kind: "file" } }));
    expect((await loadSettings()).source).toEqual({ kind: "file", path: "", speed: 1 });
    withStored(JSON.stringify({ source: { kind: "mic" } }));
    expect((await loadSettings()).source).toEqual({ kind: "mic" });
  });
});

describe("saveSettings", () => {
  it("writes to the credential store only the secrets that changed", async () => {
    withStored(null);
    const s = await loadSettings();
    const set = vi.mocked(secrets.set);
    set.mockClear();
    // Typing a 60-character URL saves the settings once per keystroke.
    const url = "https://www.youtube.com/watch?v=abcdefghijk&t=120s&list=xyz";
    for (let i = 1; i <= url.length; i++) await saveSettings({ ...s, source: { kind: "url", url: url.slice(0, i), speed: 1 } });
    expect(set).not.toHaveBeenCalled();

    await saveSettings({ ...s, llm: { ...s.llm, apiKey: "sk-1" } });
    expect(set.mock.calls).toEqual([["llm.apiKey", "sk-1"]]);
  });

  it("retries a secret whose write failed", async () => {
    withStored(null);
    const s = await loadSettings();
    const set = vi.mocked(secrets.set);
    set.mockClear();
    set.mockRejectedValueOnce(new Error("locked"));
    const next = { ...s, asr: { ...s.asr, apiKey: "k" } };
    await expect(saveSettings(next)).rejects.toThrow("locked");
    await saveSettings(next);
    expect(set.mock.calls).toEqual([["asr.apiKey", "k"], ["asr.apiKey", "k"]]);
  });
});

describe("validateSettings", () => {
  const fields = (over: { llm?: string; asr?: string; search?: Partial<typeof DEFAULT_SETTINGS.search> }) =>
    validateSettings({
      llm: { preset: "custom", baseURL: over.llm ?? "https://api.exemplo.com/v1", model: "m" },
      asr: over.asr === undefined ? DEFAULT_SETTINGS.asr : { preset: "custom", baseURL: over.asr, model: "m", language: "pt" },
      search: { ...DEFAULT_SETTINGS.search, ...over.search },
    }).map((p) => p.field);

  it("accepts the defaults", () => expect(validateSettings(DEFAULT_SETTINGS)).toEqual([]));

  it.each(["", "api.exemplo.com/v1", "ftp://x", "http://192.0.2.10:4000/v1", "http://localhost.exemplo.com/v1", "http://[::1]:4000/v1"])("refuses the base URL %j", (url) => {
    expect(fields({ llm: url, asr: url })).toEqual(["llm.baseURL", "asr.baseURL"]);
  });
  it.each(["https://api.exemplo.com/v1", "http://localhost:11434/v1", "http://127.0.0.1:8765/v1", " https://api.exemplo.com "])("accepts the base URL %j", (url) => {
    expect(fields({ llm: url, asr: url })).toEqual([]);
  });
  it("does not ask for a transcription server when the app transcribes by itself", () => {
    expect(validateSettings({ ...DEFAULT_SETTINGS, asr: { ...DEFAULT_SETTINGS.asr, preset: "parakeet", baseURL: "" } })).toEqual([]);
  });
  it("asks for the keys of the chosen search only", () => {
    expect(fields({ search: { provider: "google" } })).toEqual(["search.googleKey", "search.googleCx"]);
    expect(fields({ search: { provider: "google", googleKey: "k" } })).toEqual(["search.googleCx"]);
    expect(fields({ search: { provider: "serper", serperKey: " " } })).toEqual(["search.serperKey"]);
    expect(fields({ search: { provider: "duckduckgo" } })).toEqual([]);
  });
  it("allows over plain http exactly what the Tauri capability allows", () => {
    const allowed = capability.permissions.flatMap((p) => (typeof p !== "string" && p.identifier === "http:default" ? p.allow : []));
    for (const { url } of allowed) expect(fields({ llm: url.replace(":*", ":1234").replace("*", "exemplo.com") })).toEqual([]);
    expect(allowed.filter((a) => a.url.startsWith("http:"))).toHaveLength(2);
  });
});
