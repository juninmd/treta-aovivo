import { httpUrl, sourceKey, sourceKind } from "./search";
import type { Claim, SearchResult, Verdict } from "./types";

export type EvidenceKind = "oficial" | "notícia" | "web";

export interface SourceEntry {
  key: string;
  label: string;
  kind: EvidenceKind;
  /** Distinct checked claims that cited this source (an outlet counts once per claim). */
  citations: number;
  verdicts: Partial<Record<Verdict, number>>;
}

export interface SourceLedger {
  /** Finished, non-repeated claims considered in the ledger. */
  claims: number;
  /** Claims whose verdict cited no source at all. */
  ungrounded: number;
  /** Claims backed by a single source (outlet or site). */
  singleSource: number;
  /** Claims backed by two or more distinct sources. */
  corroborated: number;
  /** Severity verdicts resting on a single non-official source. */
  fragileVerdicts: number;
  citations: number;
  kinds: Record<EvidenceKind, number>;
  /** Share of citations that are official sources; null with no citation. */
  officialShare: number | null;
  entries: SourceEntry[];
}

const KIND_ORDER: Record<EvidenceKind, number> = { oficial: 0, notícia: 1, web: 2 };
const SEVERE: ReadonlySet<Verdict> = new Set(["falso", "enganoso"]);

function hostLabel(url: string): string {
  const safe = httpUrl(url);
  if (!safe) return "";
  return new URL(safe).hostname.replace(/^www\./, "").toLowerCase();
}

const labelOf = (r: SearchResult): string => r.outlet?.trim() || hostLabel(r.url) || "fonte desconhecida";

/**
 * Summarises the evidence base behind the scoreboard: which sources support the
 * checks, how diverse they are, and where a severe verdict rests on a single
 * non-official source. Reused verdicts and unfinished checks do not count.
 */
export function sourceLedger(claims: Claim[]): SourceLedger {
  const entries = new Map<string, SourceEntry>();
  const kinds: Record<EvidenceKind, number> = { oficial: 0, "notícia": 0, web: 0 };
  let considered = 0;
  let ungrounded = 0;
  let singleSource = 0;
  let corroborated = 0;
  let fragileVerdicts = 0;
  let citations = 0;

  for (const claim of claims) {
    if (claim.status !== "done" || claim.repeatOf) continue;
    considered++;
    const unique = new Map<string, SearchResult>();
    for (const r of claim.sources ?? []) {
      const key = sourceKey(r);
      if (!unique.has(key)) unique.set(key, r);
    }
    if (!unique.size) {
      ungrounded++;
      continue;
    }
    if (unique.size === 1) singleSource++;
    else corroborated++;
    let hasOfficial = false;
    for (const [key, r] of unique) {
      const kind = sourceKind(r);
      if (kind === "oficial") hasOfficial = true;
      kinds[kind]++;
      citations++;
      let entry = entries.get(key);
      if (!entry) {
        entry = { key, label: labelOf(r), kind, citations: 0, verdicts: {} };
        entries.set(key, entry);
      }
      entry.citations++;
      if (claim.verdict) entry.verdicts[claim.verdict] = (entry.verdicts[claim.verdict] ?? 0) + 1;
    }
    if (claim.verdict && SEVERE.has(claim.verdict) && unique.size === 1 && !hasOfficial) fragileVerdicts++;
  }

  const sorted = [...entries.values()].sort(
    (a, b) => b.citations - a.citations || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.label.localeCompare(b.label, "pt-BR"),
  );
  return {
    claims: considered,
    ungrounded,
    singleSource,
    corroborated,
    fragileVerdicts,
    citations,
    kinds,
    officialShare: citations ? kinds.oficial / citations : null,
    entries: sorted,
  };
}
