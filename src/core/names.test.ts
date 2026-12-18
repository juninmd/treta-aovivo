import { describe, expect, it } from "vitest";
import { plausibleName } from "./names";

// Guesses qwen2.5vl:3b made on the synthetic debates (homologation, Dec 2026).
const transcript = "[Falante 2] Concordo em parte, Marta. O transporte público precisa de faixa exclusiva. [Falante 1] Obrigado, João Bento.";

describe("plausibleName", () => {
  it("keeps names said in the debate, given as participants, or the moderator", () => {
    expect(plausibleName("Marta", transcript)).toBe(true);
    expect(plausibleName("João Bento", transcript)).toBe(true);
    expect(plausibleName("Joao", transcript)).toBe(true);
    expect(plausibleName("Paulo Reis", transcript, ["Paulo Reis"])).toBe(true);
    expect(plausibleName("Mediador", transcript)).toBe(true);
    expect(plausibleName("Zé", transcript, ["Zé"])).toBe(true);
  });

  it("drops a sentence returned as a name and a name nobody said", () => {
    expect(plausibleName("Concordo em parte, Marta", transcript)).toBe(false);
    expect(plausibleName("O transporte público precisa de faixa ex", transcript)).toBe(false);
    expect(plausibleName("Lula", transcript)).toBe(false);
  });
});
