import { describe, expect, it } from "vitest";
import { tidyCaptionName } from "./names";
import { DebateSession, type SessionDeps } from "./session";

const base = (over: Partial<SessionDeps>): SessionDeps => ({
  today: "2026-10-23",
  transcribe: async (clip) => clip,
  analyze: async () => ({ claims: [], fallacies: [] }),
  search: async () => [],
  judge: async () => ({ verdict: "sem evidência", explanation: "", confidence: 0, sources: [] }),
  ...over,
});

async function run(s: DebateSession, captions: [number, string][]) {
  s.handle({ type: "started", source: "t" });
  s.handle({ type: "segment", id: 1, speaker: 0, start: 0, end: 3, similarity: 0.8, newSpeaker: true, audio: "Boa noite." });
  s.handle({ type: "segment", id: 2, speaker: 1, start: 4, end: 8, similarity: 0.8, newSpeaker: true, audio: "Obrigada." });
  for (const [speaker, image] of captions) s.handle({ type: "caption", speaker, t: 1, image });
  await new Promise((r) => setTimeout(r, 0));
  await s.whenIdle();
  return Object.fromEntries(s.getState().speakers.map((x) => [x.id, x.name]));
}

describe("names from on-screen captions", () => {
  it("tidies a caption into a short name", () => {
    expect(tidyCaptionName("HELENA PRADO - CANDIDATA")).toBe("Helena Prado");
    expect(tidyCaptionName("JOÃO DA SILVA")).toBe("João da Silva");
    expect(tidyCaptionName("Rafael Lima, prefeito")).toBe("Rafael Lima");
    expect(tidyCaptionName("")).toBe("");
  });

  it("names a voice when two reads agree, not on a single read", async () => {
    const reads: Record<string, string> = { a: "Helena Prado", b: "Helena Prado", c: "Rafael Lima", d: "" };
    const s = new DebateSession(base({ readCaption: async (img) => reads[img] ?? "" }), { nameAfterTurns: 0 });
    const names = await run(s, [[1, "a"], [1, "b"], [0, "c"], [0, "d"]]);
    expect(names).toEqual({ 0: "Falante 1", 1: "Helena Prado" });
  });

  it("keeps the user's name, and outranks names guessed from the transcript", async () => {
    const s = new DebateSession(
      base({ readCaption: async () => "Helena Prado", suggestNames: async () => [{ speaker: 1, name: "Rafael", evidence: "x" }, { speaker: 0, name: "Moderador", evidence: "y" }] }),
      { nameAfterTurns: 0 },
    );
    s.handle({ type: "started", source: "t" });
    s.handle({ type: "segment", id: 1, speaker: 0, start: 0, end: 3, similarity: 0.8, newSpeaker: true, audio: "Boa noite." });
    s.renameSpeaker(0, "Mediadora");
    expect(await run(s, [[0, "x"], [0, "y"], [1, "x"], [1, "y"]])).toEqual({ 0: "Mediadora", 1: "Helena Prado" });
    await s.suggestNamesNow();
    expect(s.getState().speakers.find((x) => x.id === 1)?.name).toBe("Helena Prado");
  });

  it("keeps a caption name when its voice is merged into an unnamed one", async () => {
    let namingCalls = 0;
    const s = new DebateSession(
      base({ readCaption: async () => "Helena Prado", suggestNames: async () => { namingCalls++; return [{ speaker: 0, name: "Rafael", evidence: "x" }]; } }),
      { nameAfterTurns: 0 },
    );
    await run(s, [[1, "a"], [1, "b"]]);
    s.mergeSpeakers(1, 0);
    expect(s.getState().speakers[0].name).toBe("Helena Prado");
    await s.suggestNamesNow();
    expect(s.getState().speakers[0].name).toBe("Helena Prado");
    expect(namingCalls).toBe(0);
  });

  it("stops asking after the model refuses images", async () => {
    let calls = 0;
    const s = new DebateSession(base({ readCaption: async () => { calls++; throw new Error("model does not support image input"); } }), { nameAfterTurns: 0 });
    await run(s, [[0, "a"], [0, "b"], [1, "c"]]);
    expect(calls).toBe(1);
    expect(s.getState().messages.some((m) => m.includes("Leitura de nomes na tela desligada"))).toBe(true);
  });
});
