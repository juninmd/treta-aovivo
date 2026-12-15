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

uv run tools/test-videos/synth.py vila-aurora out/vinheta --interlude 20 --voices tts-voices
uv run tools/test-videos/synth.py vila-aurora out/gc --captions --voices tts-voices

# motor + nota de vozes e de transcrição (--asr baixa o Parakeet na primeira vez)
TRETA_PROFILE=1 src-tauri/target/debug/treta-engine --file out/tv/debate.mp4 --speed 8 --no-audio --no-faces --asr parakeet-tdt-v3 > tv.jsonl 2> tv.log
python tools/test-videos/eval_diar.py out/tv/truth.json tv.jsonl
uv run tools/test-videos/eval_asr.py out/tv/truth.json tv.jsonl tv.log

# afirmações repetidas (pares rotulados; EMBED_MODEL acha candidatas, LLM_MODEL confirma)
LLM_BASE_URL=http://localhost:11434/v1 EMBED_MODEL=granite-embedding:278m LLM_MODEL=qwen2.5:3b pnpm tsx tools/test-videos/eval_repeats.ts

# pipeline completo (precisa de LLM e transcrição de pé)
pnpm homologate --file out/vila-aurora/debate.mp4

# nomes na tela (LLM com visão; READ_CAPTIONS=0 para comparar sem a tarja)
LLM_MODEL=qwen2.5vl:3b pnpm homologate --file out/gc/debate.mp4 --out homologation/gc
python tools/test-videos/eval_names.py out/gc/truth.json homologation/gc/report.json
```

| Cenário | O que testa |
|---|---|
| `vila-aurora` | 2 candidatos + moderador, afirmações verdadeiras e falsas (capital do Brasil, ponto de ebulição) e ad hominem |
| `tres-vozes` | 3 debatedores + mediador, turnos curtos (falas de 1 s) |
| `--overlap 0.8 --noise-db -32` | réplica começando antes do fim da fala anterior, com chiado |
| `--tv` | áudio de TV: banda limitada, eco e ruído rosa constante (o VAD não encontra silêncio) |
| `--interlude 20` | 20 s de vinheta e aplauso depois da abertura: nada ali pode virar texto (`inventadas`) |
| `--captions` | tarja com o nome de quem fala na parte de baixo do vídeo, para a leitura de nomes na tela |

`eval_asr.py` compara o texto do motor com o roteiro inteiro, em ordem e sem olhar quem falou (`wer`), escreve números por extenso antes de comparar, conta palavras saídas de trechos sem fala (`inventadas`) e, com o log do `TRETA_PROFILE`, o tempo de transcrição sobre o tempo de áudio (`rtf`). `--asr whisper-turbo` roda o Whisper large-v3-turbo na CPU com os mesmos trechos, para comparar.

Limites: as vozes são todas masculinas e sintéticas, sem rosto no vídeo (as fotos não são testadas), a tarja de nome é limpa e sempre no mesmo lugar, e a fala sintética é mais estável que a humana. Serve para pegar regressões, não substitui uma live real.
