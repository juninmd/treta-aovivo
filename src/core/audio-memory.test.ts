import { describe, expect, it } from "vitest";
import { rankMoments } from "./highlights";
import { DebateSession, type SessionDeps } from "./session";
import type { Verdict } from "./types";

/** One claim per turn; the verdict is the word the turn starts with. */
const deps = (overrides: Partial<SessionDeps> = {}): SessionDeps => ({
  today: "2026-10-23",
  transcribe: async (clip) => clip,
  analyze: async ({ text }) => ({ claims: [{ quote: `afirmação ${text}`, query: text }], fallacies: [] }),
  search: async () => [{ title: "t", url: "https://example.org", snippet: "s" }],
  judge: async ({ utterance, results }) => ({ verdict: utterance.replace(/ \d+$/, "") as Verdict, explanation: "", confidence: 0.9, sources: results }),
  ...overrides,
});

async function debate(verdicts: string[], over: Partial<SessionDeps> = {}) {
  const s = new DebateSession(deps(over), { nameAfterTurns: 0 });
  verdicts.forEach((v, i) =>
    s.handle({ type: "segment", id: i + 1, speaker: i % 2, start: i * 12, end: i * 12 + 11, similarity: 0.8, newSpeaker: false, audio: `${v} ${i}` }),
  );
  s.handle({ type: "ended", t: verdicts.length * 12 });
  await s.whenIdle();
  return s;
}
const withAudio = (s: DebateSession) => s.getState().utterances.filter((u) => u.clips.length > 0);

describe("audio kept in memory", () => {
  it("a turn whose check cannot be a moment lets its audio go; one caught lying keeps it", async () => {
    const s = await debate(["falso", "impreciso", "falso", "impreciso"]);
    expect(withAudio(s).map((u) => u.text)).toEqual(["falso 0", "falso 2"]);
  });

  it("stops growing with the debate, and every moment on the list can still be heard", async () => {
    const s = await debate(Array.from({ length: 90 }, (_, i) => (i % 3 ? "verdadeiro" : "falso")));
    const { claims, fallacies } = s.getState();
    expect(withAudio(s).length).toBeLessThanOrEqual(20);
    const audible = new Set(withAudio(s).map((u) => u.id));
    expect(rankMoments(claims, fallacies).every((m) => audible.has(m.utteranceId))).toBe(true);
  });

  it("a doubtful turn keeps its audio, because a review can still make it a moment", async () => {
    const s = new DebateSession(deps(), { nameAfterTurns: 0 });
    s.handle({ type: "segment", id: 1, speaker: 0, start: 0, end: 11, similarity: 0.8, newSpeaker: true, audio: "falso 0", overlap: true });
    s.handle({ type: "ended", t: 12 });
    await s.whenIdle();
    const [turn] = withAudio(s);
    expect(turn?.uncertain).toBe("overlap");
    s.reassignTurn(turn!.id, 0);
    expect(rankMoments(s.getState().claims, [])).toHaveLength(1);
  });

  it("a turn the analysis failed on has nothing to replay", async () => {
    const s = await debate(["falso", "falso"], { analyze: async () => { throw new Error("provedor fora do ar"); } });
    expect(s.getState().errors).toHaveLength(2);
    expect(withAudio(s)).toEqual([]);
  });
});
