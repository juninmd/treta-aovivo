import { describe, expect, it } from "vitest";
import { sourceLedger } from "./sources";
import type { Claim, SearchResult, Verdict } from "./types";

const official = (host: string, path = "dados"): SearchResult => ({
  title: "Órgão oficial",
  url: `https://${host}/${path}`,
  snippet: "s",
});
const news = (outlet: string, url = "https://news.example/a"): SearchResult => ({
  title: "Notícia",
  url,
  snippet: "s",
  outlet,
});
const web = (host: string): SearchResult => ({ title: "Site", url: `https://${host}/x`, snippet: "s" });

let seq = 0;
const claim = (
  verdict: Verdict | undefined,
  sources: SearchResult[],
  extra: Partial<Claim> = {},
): Claim => ({
  id: `c${++seq}`,
  utteranceId: "u",
  speaker: 0,
  at: 0,
  quote: "q",
  query: "q",
  status: "done",
  verdict,
  sources,
  ...extra,
});

describe("source ledger", () => {
  it("counts distinct sources per claim, kinds and corroboration", () => {
    const ledger = sourceLedger([
      claim("verdadeiro", [official("ibge.gov.br"), news("Poder360"), news("Poder360", "https://news.example/b")]),
      claim("falso", [web("blog.example")]),
      claim("falso", [official("tcu.gov.br")]),
      claim(undefined, [], { status: "searching" }),
    ]);
    expect(ledger).toMatchObject({
      claims: 3,
      ungrounded: 0,
      singleSource: 2,
      corroborated: 1,
      fragileVerdicts: 1,
      citations: 4,
      kinds: { oficial: 2, "notícia": 1, web: 1 },
      officialShare: 0.5,
    });
    // The same outlet cited twice in one claim is one independent source.
    expect(ledger.entries.map((e) => [e.label, e.citations])).toEqual([
      ["ibge.gov.br", 1],
      ["tcu.gov.br", 1],
      ["Poder360", 1],
      ["blog.example", 1],
    ]);
    // Official sources sort ahead of the other kinds when citations tie.
    expect(ledger.entries[0]!.kind).toBe("oficial");
  });

  it("ignores reused verdicts and claims that cited no source", () => {
    const original = claim("falso", [official("ibge.gov.br"), news("Folha")]);
    const ledger = sourceLedger([
      original,
      claim("falso", original.sources!, { repeatOf: original.id }),
      claim("sem evidência", []),
    ]);
    expect(ledger.claims).toBe(2);
    expect(ledger.ungrounded).toBe(1);
    expect(ledger.corroborated).toBe(1);
    expect(ledger.citations).toBe(2);
    expect(ledger.entries[0]!.citations).toBe(1);
  });

  it("does not flag a severe verdict backed by an official source alone", () => {
    const ledger = sourceLedger([claim("enganoso", [official("camara.leg.br")])]);
    expect(ledger.fragileVerdicts).toBe(0);
    expect(ledger.singleSource).toBe(1);
  });

  it("tracks verdicts per source and falls back to a safe label for broken URLs", () => {
    const ledger = sourceLedger([
      claim("verdadeiro", [official("ibge.gov.br")]),
      claim("impreciso", [official("ibge.gov.br")]),
      claim("sem evidência", [{ title: "?", url: "javascript:alert(1)", snippet: "s" }]),
    ]);
    const ibge = ledger.entries.find((e) => e.label === "ibge.gov.br")!;
    expect(ibge.citations).toBe(2);
    expect(ibge.verdicts).toEqual({ verdadeiro: 1, impreciso: 1 });
    expect(ledger.entries.find((e) => e.label === "fonte desconhecida")).toMatchObject({ kind: "web", citations: 1 });
  });

  it("returns an empty ledger without citations", () => {
    expect(sourceLedger([])).toMatchObject({
      claims: 0,
      citations: 0,
      officialShare: null,
      entries: [],
      kinds: { oficial: 0, "notícia": 0, web: 0 },
    });
  });
});
