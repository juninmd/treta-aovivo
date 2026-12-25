<div align="center">

<img src=".github/assets/readme-header.png" alt="Treta ao Vivo: banner com o app transcrevendo um debate, placar com coroa no líder e checagens ao lado" width="860" />

# Treta ao Vivo

**Acompanhe um debate ao vivo sabendo quem disse o quê, quem errou e quem partiu para o ataque pessoal.**<br/>
Transcreve em tempo real, separa os falantes pela voz, checa afirmações em notícias e na web e mantém um placar com fontes.

[![CI](https://github.com/juninmd/treta-aovivo/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/juninmd/treta-aovivo/actions/workflows/ci.yml)
![Windows 11](https://img.shields.io/badge/homologado-Windows%2011-0078D4?style=for-the-badge&labelColor=1e293b)
![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white&labelColor=1e293b)
![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=white&labelColor=1e293b)
![AI SDK 7](https://img.shields.io/badge/AI%20SDK-7-f8fafc?style=for-the-badge&logo=vercel&logoColor=white&labelColor=1e293b)
![sherpa-onnx 2.0.4](https://img.shields.io/badge/sherpa--onnx-2.0.4-f97316?style=for-the-badge&labelColor=1e293b)

[Tour](#tour) · [Rodar](#rodar) · [Numa live](#numa-live) · [Como funciona](#como-funciona) · [Configuração](#configuração) · [Desenvolvimento](#desenvolvimento) · [Limitações](#limitações) · [Problemas comuns](#problemas-comuns)

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/screenshots/home-dark.png" />
  <img src=".github/assets/screenshots/home-light.png" alt="Tela principal: transcrição com cores por falante à esquerda, duelo Rafael contra Helena com coroa na líder, placar de três vozes e checagens à direita" width="860" />
</picture>

</div>

> **Cole o link do debate, clique em Iniciar e veja o placar se formar enquanto as pessoas falam.**
> Com Ollama e a transcrição Parakeet do próprio app, áudio e transcrição ficam na sua máquina; só as buscas de checagem vão para a web.

## Por que Treta ao Vivo

O escopo é um só: **acompanhar um debate enquanto ele acontece**. Não edita vídeo, não publica nada e não decide intenção de ninguém.

🎙️ **Quem fala, pela voz.** Um motor em Rust (sherpa-onnx, CAM++) agrupa as vozes em tempo real e tira as fotos do próprio vídeo.

🔎 **Checagem com fonte.** Cada afirmação verificável vira busca em notícias datadas e na web; o veredito mostra a consulta, a explicação e os links.

⚖️ **Placar que não chuta.** Fala sobreposta, quem chama o próprio nome e voz que quase não falou ficam como atribuição incerta e não pontuam até alguém revisar.

💾 **Nada se perde.** O debate vai para um SQLite a cada 4 s; se o app fechar, perde segundos, não o debate.

🔌 **Seu provedor.** LLM, transcrição e busca são escolhidos na tela, a partir de `/v1/models`; nada fixo no código.

## Tour

<table>
<tr>
<td width="50%"><img src=".github/assets/screenshots/review.png" alt="Transcrição com uma fala marcada como 'duas vozes ao mesmo tempo, atribuição incerta' e o seletor de falante aberto" /><br/><b>Revisão de quem falou</b> &ndash; fala sobreposta sai marcada e fora do placar; um clique no nome corrige e o turno passa a contar.</td>
<td width="50%"><img src=".github/assets/screenshots/checks.png" alt="Checagens com selos Falso e Verdadeiro, a consulta usada, a explicação e links de fontes" /><br/><b>Checagens com fontes</b> &ndash; veredito, consulta feita, explicação e links datados, com a confiança do julgamento.</td>
</tr>
<tr>
<td width="50%"><img src=".github/assets/screenshots/speaker.png" alt="Diálogo do falante com nome, fotos capturadas do vídeo e a opção de juntar vozes" /><br/><b>Falante</b> &ndash; nome, foto escolhida entre as capturas do vídeo e <i>juntar vozes</i> quando a mesma pessoa virou duas.</td>
<td width="50%"><img src=".github/assets/screenshots/moments.png" alt="Melhores momentos com pódio de pontos, resumo do bloco e trechos marcados como mentira, acertou e ad hominem" /><br/><b>Melhores momentos</b> &ndash; pódio, resumo do debate e os trechos decisivos com o áudio original para ouvir de novo.</td>
</tr>
<tr>
<td width="50%"><img src=".github/assets/screenshots/sources.png" alt="Placar de fontes com quantas checagens têm duas ou mais fontes e a lista das mais citadas" /><br/><b>Fontes</b> &ndash; quanto das checagens vem de fonte oficial, quantas têm duas ou mais fontes e quais são as mais citadas.</td>
<td width="50%"><img src=".github/assets/screenshots/settings.png" alt="Configuração com provedor e modelo de LLM, transcrição Whisper local e busca DuckDuckGo" /><br/><b>Configuração</b> &ndash; provedor e modelo de LLM, transcrição e busca, com os modelos listados pelo próprio provedor.</td>
</tr>
</table>

<sub>Prints gerados por <code>pnpm screenshots</code>: a interface real contra um backend simulado, com um debate fictício (Vila Aurora). Nenhuma pessoa real aparece.</sub>

## Rodar

Requisitos: Windows 11, Node 22+, pnpm 10, Rust estável, `ffmpeg` e `yt-dlp` no PATH, um LLM OpenAI-compatible (Ollama, LiteLLM, OpenRouter, OpenAI, Groq…). A transcrição padrão (Parakeet) roda dentro do app, na CPU; o Whisper local é opcional e pede GPU NVIDIA + [uv](https://docs.astral.sh/uv/).

```sh
pnpm install
pnpm tauri dev
pnpm whisper:local        # opcional, outro terminal: Whisper large-v3-turbo em 127.0.0.1:8765
```

Em **Configurar**, escolha provedor e modelo de LLM, transcrição e busca. As chaves ficam no cofre de credenciais do sistema, nunca no `localStorage`.

> [!NOTE]
> Ainda não há instalador: o app roda a partir do código e só foi homologado no Windows 11. Na primeira sessão o motor baixa os modelos de voz (≈30 MB com o padrão CAM++) e o de transcrição (≈490 MB do Parakeet), com sha256 verificado, para a pasta de dados do app. O andamento aparece no topo da tela.

## Numa live

1. **Configurar → Participantes:** `Helena Prado; Rafael Lima; Marta Souza` (ajuda a nomear as vozes).
2. **Link** com a URL da live do YouTube e velocidade **1×** → **Iniciar**. O áudio começa entre 3 e 30 s; se demorar, aparece "A fonte não envia áudio há 15 s".
3. Transmissão fora do YouTube (Globoplay, site da emissora): toque no navegador e use **Áudio do sistema**. Não há vídeo nesse modo, então escolha as fotos no diálogo do falante.
4. Clique num falante para corrigir nome, escolher foto ou **juntar vozes**. Clique no nome de um turno para dizer quem realmente falou.
5. **Melhores momentos** ao final: pódio, resumo e trechos com áudio.

Recomendado: LLM sem raciocínio estendido para acompanhar o ritmo (Ollama `qwen3.5:9b` com `reasoning_effort: none` responde em ~0,7 s).

## Como funciona

```mermaid
flowchart LR
  SRC([link · arquivo · áudio do sistema · microfone]) --> SOURCE
  subgraph ENGINE [motor de voz · processo separado]
    SOURCE[source.rs<br/>yt-dlp + ffmpeg] --> VAD[VAD silero]
    VAD --> GATE[gate.rs<br/>corte no piso de ruído]
    GATE --> DIAR[diarize.rs<br/>CAM++ → quem fala]
    DIAR --> STT[asr.rs<br/>Parakeet → texto]
    FACES --> GC[captions.rs<br/>legenda com nome]
    SOURCE --> FACES[video.rs + faces.rs<br/>fotos do vídeo]
  end
  STT -->|JSONL · sidecar.rs| SESSION[session.ts]
  FACES --> SESSION
  GC --> SESSION
  SESSION -.->|opcional| ASR[transcribe.ts<br/>Whisper por HTTP]
  SESSION --> ANALYZE[analyze.ts<br/>afirmações e falácias]
  ANALYZE --> REPEAT[repeats.ts<br/>já checada?]
  REPEAT --> SEARCH[search.ts<br/>notícias + web]
  SEARCH --> JUDGE[factcheck.ts<br/>veredito com fontes]
  JUDGE --> SCORE[score.ts<br/>placar e coroa]
  SESSION --> DB[(treta.sqlite)]
```

- **Motor em processo separado.** Com pouca memória o onnxruntime aborta o processo inteiro; cai o motor, não a janela, e a transcrição até ali fica. Só um motor roda por vez, mesmo com cliques repetidos em Iniciar.
- **Transcrição no motor.** Parakeet TDT 0.6B v3 (int8, CPU) transcreve cada trecho já separado por voz. Por ser um transducer, cada palavra fica presa a um pedaço de áudio, e vinheta, aplauso e ruído saem vazios em vez de legenda inventada. Nos vídeos de teste errou 4 a 16% das palavras, contra 10 a 38% do Whisper turbo, e transcreveu de 5 a 15 vezes mais rápido na CPU.
- **Corte no piso de ruído.** Com ruído constante (áudio de TV, música de fundo) o VAD não acha silêncio e entrega trechos de 12 s com várias pessoas. O motor mede o piso de ruído de cada trecho e corta nas pausas que ficam nesse piso, a mesma regra que o Mika usa antes de transcrever.
- **Prazo em cada chamada.** Transcrição (60 s), LLM (90 s), busca (45 s) e nomes (120 s) têm limite próprio: provedor travado vira erro visível, não fila parada.
- **Citação conferida.** O LLM devolve o trecho citado e o app o procura no texto original: afirmação que não bate com o que foi dito e falácia sem trecho literal são descartadas.
- **Juiz cego e fontes variadas.** O juiz não recebe o nome de quem falou. Cada afirmação gera duas buscas, uma da alegação e outra da fonte oficial ou primária sem repetir o número; páginas repetidas e mais de dois itens do mesmo veículo são descartados, e fontes oficiais vêm primeiro. Veredito sem fonte citada vira "sem evidência".
- **Placar de fontes.** Abaixo do placar, o app resume a base de evidências: fontes oficiais, notícias e web, checagens corroboradas por 2+ fontes, fonte única e alerta para veredito severo apoiado em uma única fonte não oficial.
- **Debate que dá para auditar.** O `treta.sqlite` guarda cada checagem com as duas buscas (`query` e `counter_query`), a explicação e os links. Banco de uma versão anterior ganha a coluna nova sozinho, sem perder debates.
- **Memória que não cresce com o debate.** Só fica guardado o áudio que ainda pode tocar em Melhores momentos.
- **Incerteza não pontua.** Duas vozes juntas, quem chama o próprio nome e voz com menos de 10 s de fala ficam marcadas até alguém revisar.
- **Nomes conferidos.** O palpite vem da fala (cumprimentos, quem é chamado antes de responder) e é checado: quem chama "Helena" pelo nome não pode ser a Helena.
- **Nome na legenda da tela.** Ao tirar a foto, o motor também envia a faixa de baixo do quadro quando ela parece ter texto. O LLM (precisa aceitar imagens) lê o nome da tarja, e a voz só fica com esse nome quando duas leituras concordam. O nome lido na tela vale mais que o deduzido da fala e nunca passa por cima do que você digitou.
- **Afirmação repetida não é checada de novo.** Repetição literal reaproveita o veredito na hora. Com um modelo de embedding configurado, a mesma afirmação com outras palavras também reaproveita. Número diferente ou uma negação a mais nunca contam como repetição.
- **Fotos estáveis.** O motor recorta o rosto que domina a cena durante falas longas; a foto automática só aparece com 3+ capturas, então corte de câmera não vira foto errada.
- **Placar:** verdadeiro +2, impreciso 0, enganoso −1, sem evidência 0 (não achar fonte não é erro de quem falou), falso −3, ad hominem −2, outra falácia −1. Veredito com confiança abaixo de 50% aparece, mas não pontua. Empate vai para quem acertou mais, não para quem falou mais. O líder do duelo ganha a coroa, que cai de novo quando a liderança muda.

## Configuração

No app, tudo é escolhido em **Configurar**. O endereço do LLM e da transcrição precisa ser `https://` ou desta máquina (`http://localhost`, `http://127.0.0.1`): um Ollama ou LiteLLM em outra máquina da rede precisa ser publicado com HTTPS ou por um túnel local.

Sem interface, a homologação (`pnpm homologate`) e o motor leem estas variáveis:

| Variável | Para quê | Padrão | Exemplo |
|---|---|---|---|
| `LLM_BASE_URL` / `LLM_MODEL` / `LLM_API_KEY` | LLM OpenAI-compatible | `http://localhost:11434/v1` / primeiro listado / — | `qwen3.5:9b` |
| `LLM_REASONING` | `reasoning_effort` enviado ao LLM | `none` | `low` |
| `ASR_BASE_URL` / `ASR_MODEL` / `ASR_API_KEY` | transcrição OpenAI-compatible; sem `ASR_BASE_URL`, ou com `ASR_MODEL=parakeet`, transcreve no motor | Parakeet no motor | `large-v3-turbo` |
| `EMBED_MODEL` | modelo de embedding no endpoint do LLM, para achar afirmação repetida com outras palavras | vazio (só repetição literal) | `granite-embedding:278m` |
| `READ_CAPTIONS` | `0` desliga a leitura de nomes na legenda | ligado | `0` |
| `SEARCH` | provedor de busca | `duckduckgo` | `serper` |
| `GOOGLE_API_KEY` + `GOOGLE_CSE_ID` / `SERPER_API_KEY` | chaves do Google Custom Search / Serper | — | — |
| `VOICE_MODEL` / `VOICE_THRESHOLD` | modelo de voz e limiar de agrupamento | `3dspeaker-campplus` / `0.55` | `0.6` |
| `PARTICIPANTS` | nomes esperados, separados por `;` | vazio | `Helena Prado; Rafael Lima` |
| `TRETA_MODELS_DIR` | pasta dos modelos de voz (app e testes `--ignored`) | pasta de dados do app | `D:\modelos\treta` |

```sh
LLM_MODEL=qwen3.5:9b pnpm homologate --speed 2                       # vídeo de referência
PARTICIPANTS="Helena Prado; Rafael Lima" pnpm homologate --url <link> --speed 1
pnpm homologate --file debate.mp4 --limit-seconds 300
```

A homologação roda o mesmo pipeline do app sem interface e gera `homologation/report.md` (+ `report.json` e fotos).
Sem live à mão, [`tools/test-videos`](tools/test-videos/README.md) gera debates fictícios com gabarito (quem fala, quando e o quê, com legenda de nome opcional) e mede a separação de vozes, a transcrição e a detecção de afirmações repetidas.

## Desenvolvimento

```sh
pnpm install                                # dependências
pnpm typecheck                              # tipos do app e dos scripts
pnpm test                                   # app, core, sessão, provedores, busca e nomes (Vitest)
pnpm build                                  # frontend em dist/
pnpm tauri dev                              # app com hot reload
pnpm screenshots                            # regenera .github/assets com a UI real e dados fictícios (usa Edge ou Chrome)
cd src-tauri && cargo test --locked --lib   # motor: clusters, sobreposição, vídeo, protocolo
cargo clippy --locked --all-targets -- -D warnings   # lint do motor, o mesmo da CI
cargo test --locked --lib -- --ignored      # exige modelos (TRETA_MODELS_DIR) e TRETA_FACE_SAMPLE
```

`treta-engine` (`src-tauri/src/bin`) é o motor em linha de comando: imprime os mesmos eventos JSONL que o app recebe.

## Contribuindo

Commits seguem [Conventional Commits](https://www.conventionalcommits.org/) (`fix:`, `feat:`, `docs:`…). Correção de bug chega com um teste que falhava antes dela. A CI roda typecheck, testes e build do frontend, e clippy e testes do motor no Windows; um PR deve estar com a CI verde antes do merge.

## Guardrails de CI

Os workflows em `.github/workflows/` chamam os guardrails reutilizáveis de [`juninmd/base-actions`](https://github.com/juninmd/base-actions) sempre por `@main`:

| Guardrail | Arquivo | Gatilhos | O que cobre |
|---|---|---|---|
| Validação de PR | `central-validate.yml` | `pull_request` | Typecheck, testes, build, lint e auditoria de dependências via `reusable-validate.yml@main`; `concurrency` cancela execuções antigas do mesmo PR |
| Segurança do histórico | `central-security.yml` | `push` na `main`, `workflow_dispatch` | Gitleaks + TruffleHog no histórico git via `reusable-security-scan.yml@main` |
| SAST | `sast.yml` | `push` na `main`/`master`, `workflow_dispatch` | TruffleHog, Trivy, Semgrep e zizmor via `reusable-sast.yml@main`; Semgrep ainda em modo relatório (`fail-semgrep: false`) |
| Segredos fora do git | `comments-scan.yml` | `issue_comment`, `issues`, `pull_request_review`, `pull_request_review_comment`, `workflow_dispatch` | Gitleaks + TruffleHog em issues, PRs, reviews e comentários via `reusable-comments-scan.yml@main`, sem cron para poupar minutos de Actions |

Os workflows declaram `permissions` mínimas no topo (`contents: read`; `issues: read` e `pull-requests: read` no `comments-scan`). Actions de terceiros usadas no `ci.yml` ficam fixadas em SHA de commit com a tag em comentário; as ações do `base-actions` ficam em `@main`. O `ci.yml` mantém `timeout-minutes` nos jobs com runner e `concurrency` nos gatilhos de `pull_request`. Não há `release-drafter` configurado: o projeto ainda não publica releases.

## Segurança

| Camada | Proteção |
|---|---|
| Comandos do app | a webview só chama os 8 comandos do app listados em `src-tauri/capabilities/default.json`; abrir link aceita só `https`, sem IP nem usuário e senha no endereço; fonte sem HTTPS aparece, mas não abre |
| Página | CSP sem plugins, frames, `base-uri` nem envio de formulário |
| Chaves | cofre de credenciais do sistema, com lista fixa de 4 nomes; a chave do Google não aparece em mensagem de erro |
| Whisper local | escuta só em 127.0.0.1 e recusa `Host` diferente ou `Origin` que não seja o app, então uma página aberta no navegador não usa sua GPU |
| Fontes de mídia | link só http(s) e sem argumentos extras para o `yt-dlp`; arquivo precisa existir e o `ffmpeg` só lê arquivo e pipe |
| Busca | resposta com tamanho máximo; links de resultado só http(s) |
| Modelos | download com sha256 verificado |

## Limitações

- Homologado só no Windows 11; macOS e Linux não foram testados.
- Duas pessoas falando ao mesmo tempo não têm atribuição confiável; esses turnos ficam marcados e fora do placar.
- Voz com menos de 10 s de fala não pontua: costuma ser pedaço de outra voz. Pontua quando falar mais ou quando alguém confirmar.
- O veredito depende das fontes encontradas. "Mentira" no placar significa afirmação classificada como falsa pelas fontes, não uma conclusão sobre intenção.
- Falácias dependem do julgamento do LLM (só entram as de confiança 70% ou mais); a pontuação por elas é a parte menos objetiva do placar.
- O DuckDuckGo pode limitar buscas em sequência; Google Custom Search ou Serper (com chave) são mais estáveis.
- Mesma pessoa em duas vozes acontece quando a voz muda muito (grito, microfone); use "juntar vozes".
- Em **Áudio do sistema** e **Microfone** não há vídeo, então não há foto automática nem nome lido da legenda.
- O Parakeet detecta o idioma sozinho e, em trecho curto e ruidoso, às vezes escreve em inglês. O Whisper (opção de transcrição) aceita idioma fixo.

## Problemas comuns

| Sintoma | Causa e saída |
|---|---|
| "O motor de voz caiu (0xC0000409)" | Faltou memória e o onnxruntime abortou. O motor roda em processo separado, então a transcrição fica; feche programas pesados e inicie de novo. |
| "o provedor não respondeu a tempo" | O LLM, a transcrição ou a busca passou do prazo. Confira se o Ollama (e o Whisper, se escolhido) está de pé; aquela fala fica sem análise e as seguintes continuam normalmente. |
| Checagens com "DuckDuckGo recusou a busca" | Limite do DuckDuckGo (o app espera e tenta de novo; as notícias seguem valendo). Clique em **Tentar de novo** na checagem que falhou. Para uma live longa, use Google ou Serper com chave. |
| Onde ficam os debates salvos | `%APPDATA%\dev.juninmd.treta-aovivo\treta.sqlite` (tabelas `debates`, `speakers`, `utterances`, `claims`, `fallacies`); passe o mouse no chip "salvo" para ver o caminho. |
| Build Rust muito lento no Windows | O antivírus escaneia `target/` e o cache de build; uma exclusão dessas pastas é decisão de quem administra a máquina. |
| Nomes "Falante N" | Preencha Participantes ou renomeie clicando no falante; o app tenta de novo a cada 20 turnos. |

## Licença

Ainda sem licença definida: até que uma seja escolhida, todos os direitos ficam com o autor.

<div align="center"><sub>Feito com Tauri, React, AI SDK e sherpa-onnx para acompanhar debates enquanto eles acontecem.</sub></div>
