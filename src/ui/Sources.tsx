import { EmptyState } from "@juninmd/sonido";
import { memo } from "react";
import { sourceLedger, type EvidenceKind } from "../core/sources";
import type { Claim } from "../core/types";
import { count } from "./common";
import "./sources.css";

const KIND_LABEL: Record<EvidenceKind, string> = { oficial: "fonte oficial", "notícia": "notícia", web: "web" };
const KIND_SHORT: Record<EvidenceKind, string> = { oficial: "oficial", "notícia": "notícia", web: "web" };

export const Sources = memo(function Sources({ claims }: { claims: Claim[] }) {
  const ledger = sourceLedger(claims);
  const share = ledger.officialShare;
  const segments = (["oficial", "notícia", "web"] as const)
    .map((kind) => ({ kind, n: ledger.kinds[kind] }))
    .filter((s) => s.n > 0);
  const shown = ledger.entries.slice(0, 5);
  const rest = ledger.entries.length - shown.length;

  return (
    <section aria-labelledby="h-sources" className="sources-sec">
      <div className="col-title">
        <h2 id="h-sources">Fontes</h2>
        <small>
          {count(ledger.entries.length, "fonte citada", "fontes citadas")}
          {ledger.claims ? ` · ${count(ledger.corroborated, "checagem corroborada", "checagens corroboradas")}` : ""}
        </small>
      </div>
      {!ledger.entries.length && (
        <EmptyState title="Sem fontes ainda" description="As fontes usadas nas checagens aparecem aqui conforme os veredictos saem." />
      )}
      {!!ledger.entries.length && (
        <div className="sources-card">
          <div className="source-mix" role="img" aria-label={segments.map((s) => `${KIND_LABEL[s.kind]}: ${s.n}`).join(", ")}>
            {segments.map((s) => (
              <span
                key={s.kind}
                className={`mix-seg k-${s.kind}`}
                style={{ flexGrow: s.n }}
                title={`${KIND_LABEL[s.kind]}: ${s.n} ${s.n === 1 ? "citação" : "citações"}`}
              />
            ))}
          </div>
          <div className="source-legend">
            {segments.map((s) => (
              <span key={s.kind}><i className={`dot k-${s.kind}`} aria-hidden="true" />{KIND_SHORT[s.kind]} <b>{s.n}</b></span>
            ))}
            {share != null && <em>{Math.round(share * 100)}% oficial</em>}
          </div>
          <p className="source-summary">
            {count(ledger.claims, "checagem concluída", "checagens concluídas")} · {ledger.corroborated} com 2+ fontes · {ledger.singleSource} com fonte única
            {ledger.ungrounded ? ` · ${ledger.ungrounded} sem fonte` : ""}
          </p>
          {ledger.fragileVerdicts > 0 && (
            <p className="source-warning" role="status">
              {count(ledger.fragileVerdicts, "veredicto severo", "veredictos severos")} apoiado{ledger.fragileVerdicts === 1 ? "" : "s"} em uma única fonte não oficial.
            </p>
          )}
          <ul className="source-list">
            {shown.map((e) => (
              <li key={e.key}>
                <span className={`dot k-${e.kind}`} aria-hidden="true" />
                <span className="source-name">{e.label}</span>
                <span className={`source-kind k-${e.kind}`}>{KIND_SHORT[e.kind]}</span>
                <b title={`${e.citations} ${e.citations === 1 ? "checagem cita" : "checagens citam"} esta fonte`}>{e.citations}×</b>
              </li>
            ))}
          </ul>
          {rest > 0 && <p className="source-more">e mais {count(rest, "fonte", "fontes")}</p>}
        </div>
      )}
    </section>
  );
});
