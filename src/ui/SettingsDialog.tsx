import { Button, Checkbox } from "@juninmd/sonido";
import { useEffect, useRef, useState } from "react";
import { validateSettings, type Settings, type SettingsField } from "../app/settings";
import { ASR_PRESETS, CHAT_PRESETS } from "../core/providers";

import { FieldError, invalid } from "./common";
import { EndpointFields } from "./ModelPicker";

const VOICE_MODELS = [
  ["3dspeaker-campplus", "CAM++ (rápido, multilíngue)"],
  ["wespeaker-resnet34", "WeSpeaker ResNet34 (mais pesado)"],
  ["nemo-titanet-small", "NeMo TitaNet small"],
] as const;

export function SettingsDialog({ open, settings, onClose, onSave }: { open: boolean; settings: Settings; onClose: () => void; onSave: (s: Settings) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(settings);
  // Problems show up on the first attempt to save, then follow the typing until they are fixed.
  const [attempted, setAttempted] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setAttempted(false);
      ref.current?.showModal();
    } else ref.current?.close();
  }, [open, settings]);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const problems = validateSettings(draft);
  const problem = (field: SettingsField) => (attempted ? problems.find((p) => p.field === field)?.message : undefined);

  // After React marked the fields, so the first wrong one can take the focus.
  useEffect(() => {
    if (attempted) ref.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus();
  }, [attempted]);

  const submit = () => {
    if (!problems.length) {
      onSave(draft);
      return onClose();
    }
    setAttempted(true);
    ref.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus();
  };

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="cfg-title">
      <form method="dialog" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <h3 id="cfg-title">Configuração</h3>
        <EndpointFields legend="LLM (OpenAI-compatible)" reasoning value={draft.llm} presets={CHAT_PRESETS} filter={(m) => !/embed|whisper|transcri/i.test(m)} urlError={problem("llm.baseURL")} onChange={(llm) => set("llm", llm)} />
        <fieldset>
          <legend>Afirmações repetidas</legend>
          <label className="wide">
            Modelo de embedding (opcional, no mesmo provedor do LLM)
            <input id="embed-model" value={draft.embedModel} placeholder="Ex.: granite-embedding:278m" onChange={(e) => set("embedModel", e.target.value.trim())} />
          </label>
          <p className="hint">Repetição literal já reaproveita a checagem. Com um modelo de embedding, a mesma afirmação com outras palavras também reaproveita, sem nova busca. Números diferentes ou uma negação nunca contam como repetição.</p>
        </fieldset>
        <EndpointFields legend="Transcrição" value={draft.asr} presets={ASR_PRESETS} filter={(m) => /whisper|transcri|turbo|large|medium|small/i.test(m)} urlError={problem("asr.baseURL")} onChange={(asr) => set("asr", { ...draft.asr, ...asr })} />
        <fieldset>
          <legend>Busca na web</legend>
          <label className="wide">
            Provedor
            <select id="search-provider" value={draft.search.provider} onChange={(e) => set("search", { ...draft.search, provider: e.target.value as Settings["search"]["provider"] })}>
              <option value="google">Google Custom Search</option>
              <option value="serper">Serper (resultados do Google)</option>
              <option value="duckduckgo">DuckDuckGo (sem chave)</option>
            </select>
          </label>
          {draft.search.provider === "google" && (
            <>
              <label>API key<input id="g-key" {...invalid("g-key", problem("search.googleKey"))} type="password" autoComplete="off" value={draft.search.googleKey} onChange={(e) => set("search", { ...draft.search, googleKey: e.target.value })} /><FieldError id="g-key" message={problem("search.googleKey")} /></label>
              <label>Search engine ID (cx)<input id="g-cx" {...invalid("g-cx", problem("search.googleCx"))} value={draft.search.googleCx} onChange={(e) => set("search", { ...draft.search, googleCx: e.target.value })} /><FieldError id="g-cx" message={problem("search.googleCx")} /></label>
            </>
          )}
          {draft.search.provider === "serper" && (
            <label className="wide">Serper API key<input id="serper-key" {...invalid("serper-key", problem("search.serperKey"))} type="password" autoComplete="off" value={draft.search.serperKey} onChange={(e) => set("search", { ...draft.search, serperKey: e.target.value })} /><FieldError id="serper-key" message={problem("search.serperKey")} /></label>
          )}
          <p className="hint">Chaves ficam no cofre do sistema operacional, não em arquivo.</p>
        </fieldset>
        <fieldset>
          <legend>Vozes e fotos</legend>
          <label className="wide">
            Participantes (opcional)
            <input id="participants" maxLength={300} value={draft.participants} placeholder="Ex.: Lula; Flávio Bolsonaro; Adriana Araújo (mediadora)" onChange={(e) => set("participants", e.target.value)} />
          </label>
          <label className="wide">
            Modelo de voz
            <select id="voice-model" value={draft.voice.voiceModel} onChange={(e) => set("voice", { ...draft.voice, voiceModel: e.target.value })}>
              {VOICE_MODELS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label>
            Limiar de voz ({draft.voice.threshold.toFixed(2)})
            <input id="voice-thr" type="range" min="0.3" max="0.9" step="0.01" value={draft.voice.threshold} onChange={(e) => set("voice", { ...draft.voice, threshold: Number(e.target.value) })} />
          </label>
          <label>
            Máx. falantes
            <input id="voice-max" type="number" min="2" max="8" value={draft.voice.maxSpeakers} onChange={(e) => set("voice", { ...draft.voice, maxSpeakers: Math.min(8, Math.max(2, Number(e.target.value) || 2)) })} />
          </label>
          <div className="wide">
            <Checkbox
              id="voice-faces"
              checked={draft.voice.captureFaces}
              onChange={(captureFaces) => set("voice", { ...draft.voice, captureFaces })}
              label="Capturar fotos de quem fala a partir do vídeo (link ou arquivo)"
            />
          </div>
          <div className="wide">
            <Checkbox
              id="read-captions"
              checked={draft.readCaptions}
              onChange={(readCaptions) => set("readCaptions", readCaptions)}
              label="Ler o nome de quem fala na legenda da tela (o LLM precisa aceitar imagens)"
            />
          </div>
          <p className="hint">Participantes ajudam a dar nome às vozes (o nome só é usado com pista na fala). Limiar maior separa mais vozes; menor junta vozes parecidas.</p>
        </fieldset>
        <div className="actions">
          <Button size="sm" appearance="outline" onClick={onClose}>Cancelar</Button>
          <Button size="sm" type="submit">Salvar</Button>
        </div>
      </form>
    </dialog>
  );
}
