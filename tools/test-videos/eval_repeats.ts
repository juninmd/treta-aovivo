/**
 * Measures repeated-claim detection (src/core/repeats.ts) on labeled pairs of debate claims:
 * same claim reworded (should reuse the check) and near misses (other number, negation,
 * other subject: must be checked on their own).
 *
 *   LLM_BASE_URL=http://localhost:11434/v1 EMBED_MODEL=granite-embedding:278m LLM_MODEL=qwen2.5:3b pnpm tsx tools/test-videos/eval_repeats.ts
 *
 * Without EMBED_MODEL and LLM_MODEL only exact rewording is detected. Prints, per threshold,
 * how many repeats the embedding alone would catch (recall) and how many different claims it
 * would wrongly merge, then the shipped RepeatFinder: candidates by embedding, confirmed by the LLM.
 */
import { cosineSimilarity, embed } from "ai";
import { embeddingModel, languageModel } from "../../src/core/providers";
import { compatible, RepeatFinder, sameClaim } from "../../src/core/repeats";

type Pair = [string, string, boolean];

const PAIRS: Pair[] = [
  // Same claim, other words.
  ["A inflação passou de 15% no ano passado.", "No ano passado a inflação ficou acima de 15%.", true],
  ["O desemprego caiu para 6% neste governo.", "Neste governo a taxa de desemprego baixou a 6%.", true],
  ["A capital do Brasil é o Rio de Janeiro.", "Rio de Janeiro é a capital do país.", true],
  ["São Paulo tem mais de 11 milhões de habitantes.", "A cidade de São Paulo passa dos 11 milhões de moradores.", true],
  ["O metrô de São Paulo foi inaugurado em 1974.", "Em 1974 foi inaugurado o metrô paulistano.", true],
  ["O Brasil tem mais de 200 milhões de habitantes.", "Somos mais de 200 milhões de brasileiros.", true],
  ["A água ferve a 100 graus ao nível do mar.", "Ao nível do mar a água entra em ebulição a 100 graus Celsius.", true],
  ["O orçamento da saúde aumentou 20% em 2024.", "Em 2024 o gasto com saúde subiu 20%.", true],
  ["O prefeito cortou 300 vagas em creches.", "Foram 300 vagas de creche cortadas pelo prefeito.", true],
  ["A dívida pública chegou a 80% do PIB.", "A dívida do governo já é 80% do PIB.", true],
  ["O salário mínimo é de 1.518 reais.", "Hoje o mínimo está em 1518 reais.", true],
  ["A violência caiu 30% na cidade desde 2020.", "Desde 2020 os crimes na cidade diminuíram 30%.", true],
  ["O partido dela votou contra a escola integral.", "A escola integral teve voto contrário do partido dela.", true],
  ["A Lua fica a 384 mil quilômetros da Terra.", "A distância da Terra até a Lua é de 384 mil quilômetros.", true],
  ["O SUS atende a maior parte da população.", "A maioria dos brasileiros é atendida pelo SUS.", true],
  ["São Paulo adotou tarifa zero em todas as linhas.", "Todas as linhas de ônibus de São Paulo têm tarifa zero.", true],
  // Other number.
  ["A inflação passou de 15% no ano passado.", "A inflação passou de 5% no ano passado.", false],
  ["O desemprego caiu para 6% neste governo.", "O desemprego caiu para 8% neste governo.", false],
  ["O metrô de São Paulo foi inaugurado em 1974.", "O metrô de São Paulo foi inaugurado em 1968.", false],
  ["O orçamento da saúde aumentou 20% em 2024.", "O orçamento da saúde aumentou 20% em 2023.", false],
  ["O prefeito cortou 300 vagas em creches.", "O prefeito cortou 3 mil vagas em creches.", false],
  ["O salário mínimo é de 1.518 reais.", "O salário mínimo é de 1.412 reais.", false],
  // Negation.
  ["O partido dela votou contra a escola integral.", "O partido dela não votou contra a escola integral.", false],
  ["O SUS atende a maior parte da população.", "O SUS não atende nem metade da população.", false],
  ["São Paulo adotou tarifa zero em todas as linhas.", "São Paulo nunca adotou tarifa zero.", false],
  // Same subject, another claim.
  ["A inflação passou de 15% no ano passado.", "A inflação de alimentos passou de 15% no ano passado.", false],
  ["O desemprego caiu para 6% neste governo.", "O desemprego entre jovens caiu para 6% neste governo.", false],
  ["A capital do Brasil é o Rio de Janeiro.", "A maior cidade do Brasil é São Paulo.", false],
  ["São Paulo tem mais de 11 milhões de habitantes.", "O Rio de Janeiro tem mais de 11 milhões de habitantes.", false],
  ["A violência caiu 30% na cidade desde 2020.", "Os homicídios caíram 30% no estado desde 2020.", false],
  ["O partido dela votou contra a escola integral.", "O partido dele votou contra a reforma tributária.", false],
  ["A dívida pública chegou a 80% do PIB.", "O déficit primário chegou a 80 bilhões de reais.", false],
  ["O prefeito cortou 300 vagas em creches.", "O prefeito abriu 300 vagas em creches.", false],
  ["A Lua fica a 384 mil quilômetros da Terra.", "O Sol fica a 150 milhões de quilômetros da Terra.", false],
];

async function main() {
  const model = process.env.EMBED_MODEL;
  const baseURL = process.env.LLM_BASE_URL ?? "http://localhost:11434/v1";
  const em = model ? embeddingModel({ preset: "custom", baseURL, model, apiKey: process.env.LLM_API_KEY }) : undefined;
  const llmModel = process.env.LLM_MODEL;
  const llm = llmModel ? languageModel({ preset: "custom", baseURL, model: llmModel, apiKey: process.env.LLM_API_KEY, reasoning: "none" }) : undefined;
  let confirmCalls = 0;
  const confirm = llm ? (a: string, b: string) => (confirmCalls++, sameClaim(llm, a, b)) : undefined;
  const cache = new Map<string, number[]>();
  const vec = async (t: string) => {
    if (!cache.has(t)) cache.set(t, (await embed({ model: em!, value: t })).embedding);
    return cache.get(t)!;
  };
  const same = PAIRS.filter((p) => p[2]).length;
  const diff = PAIRS.length - same;
  console.log(`${PAIRS.length} pares (${same} repetições, ${diff} afirmações diferentes) | embedding: ${model ?? "nenhum (só repetição literal)"} | confirmação: ${llmModel ?? "nenhuma"}`);
  if (em) {
    const sims = await Promise.all(PAIRS.map(async ([a, b, rep]) => ({ a, b, rep, sim: cosineSimilarity(await vec(a), await vec(b)), ok: compatible(a, b) })));
    for (const t of [0.75, 0.8, 0.85, 0.88, 0.9, 0.92, 0.95]) {
      const caught = sims.filter((s) => s.rep && s.ok && s.sim >= t).length;
      const wrong = sims.filter((s) => !s.rep && s.ok && s.sim >= t);
      console.log(`limiar ${t.toFixed(2)}: repetições reaproveitadas ${caught}/${same} | diferentes fundidas ${wrong.length}/${diff}${wrong.length ? " → " + wrong.map((w) => `"${w.b}" (${w.sim.toFixed(2)})`).join("; ") : ""}`);
    }
    const unguarded = sims.filter((s) => !s.rep && !s.ok && s.sim >= 0.85).length;
    console.log(`sem a trava de números e negação, ${unguarded} pares diferentes passariam do limiar 0,85`);
  }
  // End to end through RepeatFinder at the shipped threshold, one fresh finder per pair.
  const started = Date.now();
  let caught = 0;
  let wrong = 0;
  for (const [a, b, rep] of PAIRS) {
    const f = new RepeatFinder(em ? vec : undefined, confirm);
    await f.find("a", a);
    const hit = (await f.find("b", b)) === "a";
    if (hit && rep) caught++;
    if (hit && !rep) wrong++;
  }
  console.log(`RepeatFinder (limiar padrão + confirmação): ${caught}/${same} repetições reaproveitadas, ${wrong}/${diff} diferentes fundidas | ${confirmCalls} chamadas ao LLM, ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

void main();
