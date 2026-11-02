// Solo servidor. D-032: token de un solo uso para el primer registro.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const SETUP_TOKEN_BYTES = 32;
export const SETUP_TOKEN_LINE_PREFIX = "[MY LIFE OS] SETUP_TOKEN";

type Print = (line: string) => void;

/**
 * Escribe el token UNA vez en su propia línea de stdout. A propósito NO pasa por
 * `@/core/logger`: el logger lo redactaría (con razón) y no queremos añadir ninguna
 * excepción a su lista de claves sensibles. Esta es la única salida del token.
 */
const stdoutPrint: Print = (line) => {
  process.stdout.write(line + "\n");
};

const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest();

/** Token en memoria del proceso. Un reinicio genera otro nuevo (D-032). */
export class SetupTokenStore {
  private token: string | null = null;
  private consumed = false;

  constructor(private readonly print: Print = stdoutPrint) {}

  /** Genera e imprime el token si aún no existe y no se ha consumido. Idempotente. */
  ensure(): void {
    if (this.token !== null || this.consumed) return;
    this.token = randomBytes(SETUP_TOKEN_BYTES).toString("base64url");
    this.print(
      `${SETUP_TOKEN_LINE_PREFIX} (primer registro, un solo uso; se regenera al reiniciar): ${this.token}`,
    );
  }

  /**
   * Comparación en tiempo constante: SHA-256 de ambos lados (misma longitud siempre)
   * y `timingSafeEqual`, así una longitud distinta no sale antes.
   */
  matches(given: unknown): boolean {
    const expected = this.token;
    const g = typeof given === "string" ? given : "";
    const ok = timingSafeEqual(sha256(g), sha256(expected ?? ""));
    return expected !== null && g.length > 0 && ok;
  }

  /** Invalida el token (se llama dentro de la transacción que crea el primer usuario). */
  consume(): void {
    this.token = null;
    this.consumed = true;
  }

  /** Solo para deshacer `consume()` si la transacción falla después. */
  restore(token: string): void {
    this.token = token;
    this.consumed = false;
  }

  /** Valor actual para poder restaurarlo si la transacción falla. Nunca se registra. */
  peek(): string | null {
    return this.token;
  }
}

// Singleton del proceso; en dev se guarda en globalThis para sobrevivir al HMR.
const g = globalThis as unknown as { __mlosSetupToken?: SetupTokenStore };
export const setupTokenStore: SetupTokenStore = (g.__mlosSetupToken ??= new SetupTokenStore());
