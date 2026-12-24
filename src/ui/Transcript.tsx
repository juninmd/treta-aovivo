import { Button, EmptyState, Equalizer, FilterChips } from "@juninmd/sonido";
import { memo, useMemo, useState, type ReactNode } from "react";
import { locateQuote } from "../core/quotes";
import type { Claim, Fallacy, Speaker, Utterance } from "../core/types";
import { Avatar, fmt, speakerColor } from "./common";
import { useFollowTail } from "./useFollowTail";

interface Mark {
  start: number;
  end: number;
  node: (text: string) => ReactNode;
}

function highlight(u: Utterance, claims: Claim[], fallacies: Fallacy[], onClaim: (id: string) => void): ReactNode[] {
  const marks: Mark[] = [];
  for (const c of claims) {
    const m = locateQuote(u.text, c.quote);
    if (m)
      marks.push({
        ...m,
        node: (t) => (
          <button type="button" key={c.id} className="claim" data-v={c.status === "done" ? c.verdict : ""} onClick={() => onClaim(c.id)} title="Ver checagem">
            {t}
          </button>
        ),
      });
  }
  for (const f of fallacies) {
    const m = locateQuote(u.text, f.quote);
    if (m) marks.push({ ...m, node: (t) => <span key={f.id} className="fallacy" tabIndex={0} title={`${f.kind}: ${f.explanation}`} aria-label={`${t} (${f.kind}: ${f.explanation})`}>{t}</span> });
  }
  marks.sort((a, b) => a.start - b.start);
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of marks) {
    if (m.start < at) continue; // overlapping marks: first one wins
    if (m.start > at) out.push(u.text.slice(at, m.start));
    out.push(m.node(u.text.slice(m.start, m.end)));
    at = m.end;
  }
  out.push(u.text.slice(at));
  return out;
}

interface Props {
  speakers: Speaker[];
  utterances: Utterance[];
  claims: Claim[];
  fallacies: Fallacy[];
  speaking: boolean;
  running: boolean;
  onClaim: (id: string) => void;
  onReassign: (utteranceId: string, speaker: number) => void;
}

const UNCERTAIN = {
  overlap: "Duas vozes ao mesmo tempo",
  "self-address": "A fala chama o próprio falante pelo nome",
  "short-voice": "Voz que quase não falou, talvez parte de outra",
} as const;

const NO_CLAIMS: Claim[] = [];
const NO_FALLACIES: Fallacy[] = [];

export const Transcript = memo(function Transcript({ speakers, utterances, claims, fallacies, speaking, running, onClaim, onReassign }: Props) {
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | "all">("all");
  const byId = new Map(speakers.map((s) => [s.id, s]));
  // A voice merged away or a new debate leaves no such speaker: show everyone instead of an empty feed.
  const filter = picked !== "all" && byId.has(picked) ? picked : "all";
  const shown = utterances.filter((u) => filter === "all" || u.speaker === filter);
  const marksByUtterance = useMemo(() => {
    const map = new Map<string, { claims: Claim[]; fallacies: Fallacy[] }>();
    const bucket = (id: string) => {
      let bucket = map.get(id);
      if (!bucket) {
        bucket = { claims: [], fallacies: [] };
        map.set(id, bucket);
      }
      return bucket;
    };
    for (const c of claims) bucket(c.utteranceId).claims.push(c);
    for (const f of fallacies) bucket(f.utteranceId).fallacies.push(f);
    return map;
  }, [claims, fallacies]);

  const { end, unseen, jump } = useFollowTail(shown.length, String(filter));

  return (
    <section aria-labelledby="h-feed">
      <div className="col-title">
        <h2 id="h-feed">Transcrição</h2>
        <small>sublinhado = afirmação checável · clique para ver a checagem</small>
      </div>
      <FilterChips
        label="Filtrar por falante"
        allLabel="Todos"
        chips={speakers.map((s) => ({ key: String(s.id), label: s.name }))}
        value={filter === "all" ? null : String(filter)}
        onChange={(key) => setPicked(key === null ? "all" : Number(key))}
      />
      <div className="feed" aria-live="polite">
        {!shown.length && (
          <EmptyState
            title={running ? "Ouvindo…" : "Sem falas ainda"}
            description={running ? "A primeira fala aparece alguns segundos depois de terminar." : "Escolha a fonte do debate e clique em Iniciar. Cada voz ganha uma cor, um nome e uma foto."}
          />
        )}
        {shown.map((u) => {
          const sp = byId.get(u.speaker);
          const marks = marksByUtterance.get(u.id);
          const uClaims = marks?.claims ?? NO_CLAIMS;
          const uFallacies = marks?.fallacies ?? NO_FALLACIES;
          return (
            <div key={u.id} className={`turn ${u.closed ? "" : "partial"}`} style={{ ["--c" as string]: speakerColor(u.speaker) }}>
              <div className="side">
                <Avatar speaker={sp} />
                <span className="t">{fmt(u.start)}</span>
              </div>
              <div>
                {reviewing === u.id ? (
                  <select
                    className="who-select"
                    autoFocus
                    aria-label="Quem disse este trecho"
                    value={u.speaker}
                    onChange={(e) => { onReassign(u.id, Number(e.target.value)); setReviewing(null); }}
                    onBlur={() => setReviewing(null)}
                    onKeyDown={(e) => e.key === "Escape" && setReviewing(null)}
                  >
                    {speakers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                ) : u.closed ? (
                  <button type="button" className="who" title="Corrigir quem disse este trecho" onClick={() => setReviewing(u.id)}>
                    {sp?.name ?? `Falante ${u.speaker + 1}`}
                  </button>
                ) : (
                  <span className="who">{sp?.name ?? `Falante ${u.speaker + 1}`}</span>
                )}
                {u.reviewed && <span className="reviewed" title="Revisado">✓ revisado</span>}
                {!u.closed && <Equalizer color="var(--c)" />}
                <p>{highlight(u, uClaims, uFallacies, onClaim)}</p>
                {u.uncertain && (
                  <p className="hint uncertain">
                    {UNCERTAIN[u.uncertain]} · atribuição incerta, não pontua ·{" "}
                    <Button variant="link" onClick={() => onReassign(u.id, u.speaker)}>confirmar {sp?.name ?? "falante"}</Button>
                    {" · "}
                    <Button variant="link" onClick={() => setReviewing(u.id)}>trocar falante</Button>
                  </p>
                )}
                {uFallacies.length > 0 && (
                  <div className="tags">
                    {uFallacies.map((f) => <span key={f.id} className="tag f" tabIndex={0} title={f.explanation} aria-label={`${f.kind}: ${f.explanation}`}>{f.kind}</span>)}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {running && speaking && <div className="listening">ouvindo<Equalizer color="var(--c)" /></div>}
        <div ref={end} />
      </div>
      {unseen > 0 && (
        <Button size="sm" className="jump" onClick={jump}>
          Novas falas ({unseen}) ↓
        </Button>
      )}
    </section>
  );
});
