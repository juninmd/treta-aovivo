import { cosineSimilarity } from "ai";
import { createLimiter } from "./limiter";

/**
 * Cosine similarity from which two claims count as the same one. A conservative start:
 * a missed repeat only costs one more search, a wrong merge copies a verdict onto another
 * claim. Measure with tools/test-videos/eval_repeats.ts against the embedding model in use
 * before changing it; numbers and negations are checked apart (`compatible`).
 */
export const REPEAT_SIMILARITY = 0.85;

const NEGATION = /\b(n[aã]o|nunca|jamais|nenhum|nenhuma|nada|nem)\b/g;

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}%]+/gu, " ")
    .trim();

/** Numbers as written ("15", "4,8", "200"): a claim with another number is another claim. */
export function numbersOf(text: string): string[] {
  return [...text.matchAll(/\d+(?:[.,]\d+)*/g)].map((m) => m[0].replace(/[.,](?=\d{3}\b)/g, "").replace(",", ".")).sort();
}

const negations = (text: string) => normalize(text).match(NEGATION)?.length ?? 0;

/**
 * Embeddings put "a inflação passou de 15%" and "a inflação passou de 5%" side by side,
 * and "X é verdade" next to "X não é verdade". Those must never share a verdict.
 */
export function compatible(a: string, b: string): boolean {
  return numbersOf(a).join("|") === numbersOf(b).join("|") && negations(a) === negations(b);
}

export type Embed = (text: string) => Promise<number[]>;

/**
 * Finds a claim that was already checked, so a debater who repeats an accusation does
 * not cost another search and another judgement. Exact rewording is caught without a
 * model; paraphrases need `embed`. Lookups run one at a time, in arrival order, so
 * a repeat always sees the claim it repeats.
 */
export class RepeatFinder {
  private seen: { id: string; text: string; norm: string; vector?: number[] }[] = [];
  private queue = createLimiter(1);

  constructor(private embed?: Embed, private threshold = REPEAT_SIMILARITY) {}

  /** The id of an earlier claim this one repeats, if any; then remembers this one. */
  find(id: string, text: string): Promise<string | undefined> {
    return this.queue(async () => {
      const norm = normalize(text);
      const exact = this.seen.find((s) => s.norm === norm);
      if (exact) return exact.id;
      let vector: number[] | undefined;
      try {
        vector = this.embed ? await this.embed(text) : undefined;
      } catch {
        // Without a vector the claim is simply checked again.
      }
      let best: { id: string; sim: number } | undefined;
      for (const s of this.seen) {
        if (!vector || !s.vector || !compatible(text, s.text)) continue;
        const sim = cosineSimilarity(vector, s.vector);
        if (sim >= this.threshold && sim > (best?.sim ?? 0)) best = { id: s.id, sim };
      }
      this.seen.push({ id, text, norm, vector });
      return best?.id;
    });
  }
}
