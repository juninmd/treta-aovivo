import { generateText } from "ai";
import { describe, expect, it } from "vitest";
import { endpointHost, engineAsrModel, languageModel, listModels, withPreset, type Endpoint } from "./providers";

async function sentBody(ep: Endpoint): Promise<Record<string, unknown>> {
  let body: Record<string, unknown> = {};
  const fake = (async (_url: string, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return new Response(
      JSON.stringify({ id: "x", object: "chat.completion", created: 0, model: ep.model, choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }] }),
      { headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;
  await generateText({ model: languageModel(ep, fake), prompt: "oi" });
  return body;
}

describe("reasoning effort", () => {
  it("turns thinking off by default on Ollama so live analysis stays fast", async () => {
    const body = await sentBody({ preset: "ollama", baseURL: "http://localhost:11434/v1", model: "qwen3.5:9b" });
    expect(body.reasoning_effort).toBe("none");
  });
  it("leaves hosted providers alone unless asked (OpenAI rejects the field on non-reasoning models)", async () => {
    expect((await sentBody({ preset: "openai", baseURL: "https://api.openai.com/v1", model: "gpt-4o-mini", apiKey: "k" })).reasoning_effort).toBeUndefined();
    expect((await sentBody({ preset: "openrouter", baseURL: "https://openrouter.ai/api/v1", model: "m", reasoning: "low" })).reasoning_effort).toBe("low");
  });
});

describe("engineAsrModel", () => {
  it("maps only in-engine presets to an engine model", () => {
    expect(engineAsrModel({ preset: "parakeet" })).toBe("parakeet-tdt-v3");
    expect(engineAsrModel({ preset: "whisperLocal" })).toBeUndefined();
  });
});

describe("switching provider", () => {
  const openai: Endpoint = { preset: "openai", baseURL: "https://api.openai.com/v1", model: "gpt", apiKey: "fake-openai-123", reasoning: "low" };

  it("never carries the previous provider's key to the new host", () => {
    expect(withPreset(openai, "groq")).toEqual({ preset: "groq", baseURL: "https://api.groq.com/openai/v1", model: "", apiKey: "", reasoning: undefined });
  });
  it("restores the key already typed for that host", () => {
    const keys = new Map([[openai.baseURL, "fake-openai-123"]]);
    const groq = withPreset(openai, "groq", keys);
    expect(groq.apiKey).toBe("");
    expect(withPreset(groq, "openai", keys).apiKey).toBe("fake-openai-123");
  });
  it("keeps the key when the host stays the same", () => {
    expect(withPreset(openai, "custom")).toMatchObject({ preset: "custom", baseURL: openai.baseURL, apiKey: "fake-openai-123" });
  });
  it("lists models without Authorization when there is no key", async () => {
    const sent: HeadersInit[] = [];
    const fake = (async (_url: string, init?: RequestInit) => {
      sent.push(init?.headers ?? {});
      return Response.json({ data: [] });
    }) as typeof fetch;
    await listModels(withPreset(openai, "groq"), fake);
    await listModels(openai, fake);
    expect(sent.map((h) => new Headers(h).get("authorization"))).toEqual([null, "Bearer fake-openai-123"]);
  });
  it("names the host that receives the key, and nothing while the URL is incomplete", () => {
    expect(endpointHost("http://localhost:11434/v1")).toBe("localhost:11434");
    expect(endpointHost("https://")).toBe("");
  });
});
