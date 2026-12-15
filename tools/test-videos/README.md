# Vídeos de teste com gabarito

Debates fictícios sintetizados com vozes Piper em português, para homologar o motor de voz sem depender de uma live. Cada vídeo sai com `truth.json` (quem fala, quando e o texto exato), então dá para medir a separação de vozes e a transcrição.

```sh
# vozes (uma vez): sherpa-onnx, release tts-models
for v in faber-medium jeff-medium cadu-medium edresson-low; do
  curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-pt_BR-$v.tar.bz2
done
curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-pt_PT-tugao-medium.tar.bz2
mkdir -p tts-voices && for f in vits-piper-*.tar.bz2; do tar xjf $f -C tts-voices; done

# vídeos
uv run tools/test-videos/synth.py vila-aurora out/vila-aurora --voices tts-voices
uv run tools/test-videos/synth.py tres-vozes out/tres-vozes --voices tts-voices
uv run tools/test-videos/synth.py vila-aurora out/cruzada --overlap 0.8 --noise-db -32 --voices tts-voices
uv run tools/test-videos/synth.py tres-vozes out/tv --tv --voices tts-voices

# motor + nota
src-tauri/target/debug/treta-engine --file out/tv/debate.mp4 --speed 8 --no-audio --no-faces > tv.jsonl
python tools/test-videos/eval_diar.py out/tv/truth.json tv.jsonl

# pipeline completo (precisa de LLM e transcrição de pé)
pnpm homologate --file out/vila-aurora/debate.mp4
```

| Cenário | O que testa |
|---|---|
| `vila-aurora` | 2 candidatos + moderador, afirmações verdadeiras e falsas (capital do Brasil, ponto de ebulição) e ad hominem |
| `tres-vozes` | 3 debatedores + mediador, turnos curtos (falas de 1 s) |
| `--overlap 0.8 --noise-db -32` | réplica começando antes do fim da fala anterior, com chiado |
| `--tv` | áudio de TV: banda limitada, eco e ruído rosa constante (o VAD não encontra silêncio) |

Limites: as vozes são todas masculinas e sintéticas, sem rosto no vídeo (as fotos não são testadas), e a fala sintética é mais estável que a humana. Serve para pegar regressões, não substitui uma live real.
