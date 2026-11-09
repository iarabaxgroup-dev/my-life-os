import { describe, expect, it } from "vitest";
import { SETUP_TOKEN_BYTES } from "@/server/auth/setup-token";
import { invalidSetupTokenCandidate } from "../helpers/invalid-setup-token";

const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/**
 * Construcción que provocaba T-1. No la usa el test de rechazo: solo demuestra
 * que coincide con el token exactamente cuando este acaba en «A».
 */
function candidatoHistoricoT1(real: string): string {
  return real.slice(0, -1) + "A";
}

describe("candidato inválido de setupToken (T-1, issue #32)", () => {
  it("la construcción histórica coincide con el token exactamente cuando acaba en A", () => {
    const bases = ["", "A", "B", ALFABETO, "A".repeat(42), "B".repeat(42)];
    const finales = ["", ...ALFABETO, "!", "ñ", "\u0000"];
    for (const base of bases) {
      for (const fin of finales) {
        const real = base + fin;
        expect(candidatoHistoricoT1(real) === real).toBe(real.endsWith("A"));
        expect(invalidSetupTokenCandidate(real)).not.toBe(real);
        if (real.length > 0) {
          expect(invalidSetupTokenCandidate(real)).toHaveLength(real.length);
          expect(invalidSetupTokenCandidate(real).endsWith(real.endsWith("A") ? "B" : "A")).toBe(
            true,
          );
        }
      }
    }
  });

  it("un token real de 32 bytes solo acaba en 16 caracteres y el histórico choca solo con A", () => {
    // 32 bytes = 256 bits. base64url agrupa de 6 en 6, así que el último carácter
    // solo lleva los 4 bits bajos del último byte (índice múltiplo de 4). Por eso
    // «A» sale 1 de cada 16, no 1 de cada 64. Sin azar: se recorren los 16 nibble.
    expect(SETUP_TOKEN_BYTES).toBe(32);
    const vistos = new Set<string>();
    for (let nibble = 0; nibble < 16; nibble++) {
      for (const alto of [0, 0xa0]) {
        const buf = Buffer.alloc(SETUP_TOKEN_BYTES, 0x5a);
        buf[0] = nibble;
        buf[31] = alto | nibble;
        const real = buf.toString("base64url");
        const ultimo = real.at(-1) ?? "";
        expect(real).toHaveLength(43);
        expect(ALFABETO.indexOf(ultimo)).toBe(nibble * 4);
        vistos.add(ultimo);
        expect(candidatoHistoricoT1(real) === real).toBe(nibble === 0);
        expect(invalidSetupTokenCandidate(real)).not.toBe(real);
        expect(invalidSetupTokenCandidate(real)).toHaveLength(43);
      }
    }
    expect([...vistos]).toEqual([
      "A",
      "E",
      "I",
      "M",
      "Q",
      "U",
      "Y",
      "c",
      "g",
      "k",
      "o",
      "s",
      "w",
      "0",
      "4",
      "8",
    ]);
    expect(vistos.has("A")).toBe(true);
    expect(vistos.has("B")).toBe(false);
  });
});
