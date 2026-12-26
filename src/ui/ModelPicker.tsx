import { Button } from "@juninmd/sonido";
import { keyIsPrivate, parseBaseURL } from "../core/endpoints";
import { afterPause } from "../core/pause";
import { useEffect, useRef, useState } from "react";
import { defaultReasoning, endpointHost, engineAsrModel, listModels, PRESETS, REASONING, withPreset, type Endpoint, type PresetId, type Reasoning } from "../core/providers";
import { httpFetch } from "../platform/tauri";
import { count, FieldError, invalid } from "./common";

interface Props {
  legend: string;
  /** Shows the reasoning-effort control (chat models only). */
  reasoning?: boolean;
  value: Endpoint;
  presets: readonly PresetId[];
  onChange: (e: Endpoint) => void;
  /** Hides models that cannot do this job (e.g. embeddings for chat). */
  filter?: (id: string) => boolean;
  /** Why the base URL cannot be saved, shown under the field. */
  urlError?: string;
}

const NO_MODELS: string[] = [];

const REASONING_LABEL: Record<Reasoning, string> = { default: "padrão do provedor", none: "desligado (mais rápido)", low: "baixo", medium: "médio", high: "alto" };

export function EndpointFields({ legend, value, presets, onChange, filter = () => true, reasoning = false, urlError }: Props) {
  // The list remembers which endpoint it came from: after a provider switch the old
  // provider's models must not be shown or auto-picked for the new base URL.
  const [listed, setListed] = useState({ baseURL: "", models: NO_MODELS });
  const models = listed.baseURL === value.baseURL ? listed.models : NO_MODELS;
  const latestRequest = useRef(0);
  // Keys typed while the app is open, by base URL: coming back to a provider restores its own key.
  const keys = useRef(new Map<string, string>());
  const host = endpointHost(value.baseURL);
  const [status, setStatus] = useState("");
  const id = legend.replace(/\W+/g, "-").toLowerCase();

  const inEngine = !!engineAsrModel(value);

  async function refresh(ep = value, signal?: AbortSignal) {
    if (engineAsrModel(ep)) return setStatus("");
    if (!ep.baseURL) return setStatus("Informe a base URL.");
    if (!parseBaseURL(ep.baseURL)) return setStatus("Complete a base URL: ela começa com http:// ou https://.");
    const request = ++latestRequest.current;
    const withheld = ep.apiKey && !keyIsPrivate(ep.baseURL) ? "Chave não enviada: endpoint sem HTTPS. " : "";
    setStatus("Lendo modelos…");
    try {
      const list = (await listModels(ep, httpFetch, signal)).filter(filter);
      if (request !== latestRequest.current) return; // a newer endpoint/key is being listed
      setListed({ baseURL: ep.baseURL, models: list });
      const found = list.length ? `${count(list.length, "modelo", "modelos")} em ${ep.baseURL}/models` : "O endpoint não listou modelos; digite o nome.";
      setStatus(withheld + found);
    } catch (e) {
      if (request !== latestRequest.current) return;
      setListed({ baseURL: ep.baseURL, models: NO_MODELS });
      setStatus(`${withheld}Não consegui listar: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  useEffect(() => {
    // Refresh only when the endpoint itself changes, not on every model pick, and only after a
    // pause: a half-typed address may be somebody else's host, and it would receive the key.
    latestRequest.current++; // an answer still on its way belongs to the previous endpoint
    return afterPause((signal) => refresh(value, signal));
  }, [value.baseURL, value.apiKey]);

  useEffect(() => {
    // "Use whatever is available": the first listed model fills an empty choice,
    // also after the parent resets its draft.
    if (!value.model && models[0]) onChange({ ...value, model: models[0] });
  }, [models, value.model]);

  return (
    <fieldset>
      <legend>{legend}</legend>
      <label>
        Provedor
        <select id={`${id}-preset`} value={value.preset} onChange={(e) => {
          keys.current.set(value.baseURL, value.apiKey ?? "");
          onChange(withPreset(value, e.target.value as PresetId, keys.current));
        }}>
          {presets.map((p) => <option key={p} value={p}>{PRESETS[p].label}</option>)}
        </select>
      </label>
      {inEngine ? (
        <p className="hint wide">Transcreve dentro do app, na CPU, sem servidor nem GPU. Na primeira sessão baixa o modelo (cerca de 490 MB, sha256 conferido).</p>
      ) : (
      <>
      <label>
        API key
        <input id={`${id}-key`} type="password" autoComplete="off" value={value.apiKey ?? ""} placeholder={PRESETS[value.preset].needsKey ? "obrigatória" : "opcional"} aria-describedby={host ? `${id}-key-host` : undefined} onChange={(e) => onChange({ ...value, apiKey: e.target.value })} />
      </label>
      {host && <p className="hint" id={`${id}-key-host`}>A chave é enviada apenas para {host}.</p>}
      <label className="wide">
        Base URL
        <input id={`${id}-url`} value={value.baseURL} {...invalid(`${id}-url`, urlError)} onChange={(e) => onChange({ ...value, baseURL: e.target.value, preset: "custom" })} />
        <FieldError id={`${id}-url`} message={urlError} />
      </label>
      <div className="model-row">
        <label>
          Modelo
          {models.length ? (
            <select id={`${id}-model`} value={value.model} onChange={(e) => onChange({ ...value, model: e.target.value })}>
              {!models.includes(value.model) && <option value={value.model}>{value.model || "escolha um modelo"}</option>}
              {models.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          ) : (
            <input id={`${id}-model`} value={value.model} placeholder="nome do modelo" onChange={(e) => onChange({ ...value, model: e.target.value })} />
          )}
        </label>
        <Button size="xs" appearance="outline" onClick={() => void refresh()}>Atualizar lista</Button>
      </div>
      </>
      )}
      {reasoning && (
        <label className="wide">
          Raciocínio (reasoning_effort)
          <select id={`${id}-reasoning`} value={value.reasoning ?? defaultReasoning(value.preset)} onChange={(e) => onChange({ ...value, reasoning: e.target.value as Reasoning })}>
            {REASONING.map((r) => <option key={r} value={r}>{REASONING_LABEL[r]}</option>)}
          </select>
        </label>
      )}
      <p className="hint">{status}</p>
    </fieldset>
  );
}
