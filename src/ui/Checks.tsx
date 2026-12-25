import { Button, EmptyState, Stamp, type StampTone } from "@juninmd/sonido";
import { memo } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { lowConfidence } from "../core/score";
import { httpUrl, openableUrl } from "../core/search";
import type { Claim, Speaker, Verdict } from "../core/types";
import { Avatar, count, fmt, speakerColor } from "./common";

const STAMP: Record<Claim["status"], string> = { searching: "buscando…", judging: "julgando…", done: "", error: "falhou" };

// Sonido's stamp carries the same five verdicts the scoreboard uses.
const VERDICT_TONE: Record<Verdict, StampTone> = {
  verdadeiro: "true",
  falso: "false",
  enganoso: "misleading",
  impreciso: "imprecise",
  "sem evidência": "none",
};

/** Why a source shows as text instead of a link. */
const blockedLink = (url: string) =>
  url.startsWith("http:")
    ? { label: "(sem HTTPS)", why: "O app só abre fontes com HTTPS, porque sem ele a página pode ser alterada no caminho." }
    : { label: "(link não abre)", why: "O endereço usa um IP ou traz usuário e senha embutidos, comum em golpes." };

const stampTone = (c: Claim): StampTone => (c.status === "done" && c.verdict ? VERDICT_TONE[c.verdict] : "pending");

export const Checks = memo(function Checks({ claims, speakers, focus, onRetry }: { claims: Claim[]; speakers: Speaker[]; focus: string | null; onRetry: (id: string) => void }) {
  const byId = new Map(speakers.map((s) => [s.id, s]));
  const done = claims.filter((c) => c.status === "done").length;
  const failed = claims.filter((c) => c.status === "error").length;
  const active = claims.length - done - failed;
  return (
    <section aria-labelledby="h-checks">
      <div className="col-title">
        <h2 id="h-checks">Checagens</h2>
        <small>{count(done, "concluída", "concluídas")} · {active} em andamento{failed ? ` · ${count(failed, "falhou", "falharam")}` : ""}</small>
      </div>
      <div className="checks">
        {!claims.length && <EmptyState title="Nenhuma checagem ainda" description="Números, valores e dados citados aparecem aqui com o veredicto e as fontes." />}
        {[...claims].reverse().map((c) => {
          const sp = byId.get(c.speaker);
          return (
            <article key={c.id} id={`chk-${c.id}`} className={`check ${focus === c.id ? "flash" : ""}`} style={{ ["--c" as string]: speakerColor(c.speaker) }}>
              <header>
                <span className="who-line"><Avatar speaker={sp} /><span className="spk">{sp?.name} · {fmt(c.at)}{c.uncertain && " · atribuição incerta"}</span></span>
                <Stamp tone={stampTone(c)}>
                  {c.status === "done" ? c.verdict : STAMP[c.status]}
                </Stamp>
              </header>
              <blockquote>“{c.quote}”</blockquote>
              <div className="q">busca: {c.query}{c.counterQuery ? ` · fonte primária: ${c.counterQuery}` : ""}</div>
              {c.explanation && <p className="why">{c.explanation}</p>}
              {c.repeatOf && <p className="why">Mesma afirmação de {fmt(claims.find((o) => o.id === c.repeatOf)?.at ?? c.at)}: veredito reaproveitado, sem nova busca.</p>}
              {c.error && <p className="why err">{c.error}</p>}
              {c.status === "error" && <Button size="xs" appearance="outline" aria-label={`Tentar de novo a checagem de “${c.quote}”`} onClick={() => onRetry(c.id)}>Tentar de novo</Button>}
              {!!c.sources?.length && (
                <ul className="src">
                  {c.sources.map((s) => {
                    // Sources come from the web: a malformed one must not break the page, and only a safe one opens.
                    const url = httpUrl(s.url);
                    const open = openableUrl(s.url);
                    const blocked = url && !open ? blockedLink(url) : null;
                    return (
                      <li key={s.url} title={blocked ? `${s.url}\n${blocked.why}` : s.url}>
                        <Button variant="link" disabled={!open} onClick={() => open && void openUrl(open)}>{s.title || s.url}</Button>
                        {url && <span> — {new URL(url).hostname}{blocked && ` ${blocked.label}`}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
              {c.confidence != null && <div className="conf">confiança {Math.round(c.confidence * 100)}%{lowConfidence(c) ? " · não pontua" : ""}</div>}
            </article>
          );
        })}
      </div>
    </section>
  );
});
