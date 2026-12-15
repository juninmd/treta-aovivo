import { describe, expect, it } from "vitest";
import { compatible, numbersOf, RepeatFinder } from "./repeats";
import { DebateSession, type SessionDeps } from "./session";

/** Fake embedding: texts sharing a topic word point the same way. */
const topicEmbed = async (text: string) => ["inflação", "capital", "lua"].map((w) => (text.toLowerCase().includes(w) ? 1 : 0.01));
/** Fake confirmation: rejects a narrower scope ("de alimentos"), as the LLM does. */
const confirm = async (a: string, b: string) => a.includes("alimentos") === b.includes("alimentos");

describe("RepeatFinder", () => {
  it("finds exact rewording without a model and paraphrases with one", async () => {
    const plain = new RepeatFinder();
    expect(await plain.find("c1", "A inflação passou de 15% no ano passado.")).toBeUndefined();
    expect(await plain.find("c2", "a inflação passou de 15% no ano passado")).toBe("c1");
    expect(await plain.find("c3", "No ano passado a inflação foi acima de 15%")).toBeUndefined();

    const semantic = new RepeatFinder(topicEmbed, confirm, 0.9);
    await semantic.find("c1", "A inflação passou de 15% no ano passado.");
    expect(await semantic.find("c2", "No ano passado a inflação foi acima de 15%")).toBe("c1");
    expect(await semantic.find("c3", "A capital do Brasil é o Rio de Janeiro")).toBeUndefined();
  });

  it("merges a paraphrase only when the confirmation agrees", async () => {
    // Embeddings alone put a narrower claim right next to the broad one (eval_repeats.ts: 0.94).
    const f = new RepeatFinder(topicEmbed, confirm, 0.9);
    await f.find("c1", "A inflação passou de 15% no ano passado.");
    expect(await f.find("c2", "A inflação de alimentos passou de 15% no ano passado.")).toBeUndefined();
    const noConfirm = new RepeatFinder(topicEmbed, undefined, 0.5);
    await noConfirm.find("c1", "A inflação passou de 15% no ano passado.");
    expect(await noConfirm.find("c2", "No ano passado a inflação foi acima de 15%")).toBeUndefined();
    // The closest candidate rejected, the next one confirmed.
    const second = new RepeatFinder(topicEmbed, confirm, 0.9);
    await second.find("c1", "A inflação passou de 15% no ano passado.");
    await second.find("c2", "A inflação de alimentos passou de 15% no ano passado.");
    expect(await second.find("c3", "Os alimentos: inflação acima de 15% no ano passado")).toBe("c2");
    const failing = new RepeatFinder(topicEmbed, async () => Promise.reject(new Error("timeout")), 0.5);
    await failing.find("c1", "A inflação passou de 15% no ano passado.");
    expect(await failing.find("c2", "No ano passado a inflação foi acima de 15%")).toBeUndefined();
  });

  it("never merges claims with other numbers or an added negation", async () => {
    const f = new RepeatFinder(topicEmbed, confirm, 0.5);
    await f.find("c1", "A inflação passou de 15% no ano passado.");
    expect(await f.find("c2", "A inflação passou de 5% no ano passado.")).toBeUndefined();
    expect(await f.find("c3", "A inflação não passou de 15% no ano passado.")).toBeUndefined();
    expect(compatible("cresceu 4,8%", "cresceu 4.8 %")).toBe(true);
    expect(numbersOf("1.000 pessoas e 2,5 milhões")).toEqual(["1000", "2.5"]);
  });

  it("checks again when the embedding fails", async () => {
    const f = new RepeatFinder(async () => Promise.reject(new Error("offline")), confirm, 0.5);
    await f.find("c1", "A inflação passou de 15%.");
    expect(await f.find("c2", "Inflação acima de 15%")).toBeUndefined();
  });
});

describe("repeated claims in a session", () => {
  it("reuse the first check instead of searching again", async () => {
    const calls: string[] = [];
    const quote = "a inflação passou de 15% no ano passado";
    const deps: SessionDeps = {
      today: "2026-10-23",
      transcribe: async (clip) => clip,
      analyze: async (i) => ({ claims: i.text.includes("15%") ? [{ quote: i.text.includes("Repito") ? "Repito: a inflação ficou acima de 15% no ano passado" : quote, query: "inflação" }] : [], fallacies: [] }),
      search: async (q) => {
        calls.push(q);
        return [{ title: "IPCA", url: "https://example.org", snippet: "4,8%" }];
      },
      judge: async (i) => ({ verdict: "falso", explanation: "IPCA foi 4,8%", confidence: 0.9, sources: i.results }),
      embed: topicEmbed,
      sameClaim: confirm,
    };
    const s = new DebateSession(deps, { nameAfterTurns: 0 });
    s.handle({ type: "started", source: "t" });
    s.handle({ type: "segment", id: 1, speaker: 0, start: 0, end: 3, similarity: 0.8, newSpeaker: true, audio: "A inflação passou de 15% no ano passado." });
    s.handle({ type: "segment", id: 2, speaker: 1, start: 4, end: 6, similarity: 0.8, newSpeaker: true, audio: "Isso não é verdade." });
    s.handle({ type: "segment", id: 3, speaker: 0, start: 7, end: 10, similarity: 0.8, newSpeaker: false, audio: "Repito, 15% de inflação." });
    s.handle({ type: "ended", t: 10 });
    await new Promise((r) => setTimeout(r, 0));
    await s.whenIdle();
    const claims = s.getState().claims;
    expect(claims).toHaveLength(2);
    expect(calls).toEqual(["inflação"]);
    expect(claims[1]).toMatchObject({ status: "done", verdict: "falso", repeatOf: claims[0]!.id, explanation: "IPCA foi 4,8%" });
  });
});
