import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/core/errors";
import { createLogger } from "@/core/logger";
import { verifyPassword } from "@/server/auth/password";
import { registerFirstUser as register } from "@/server/auth/register";
import { SETUP_TOKEN_LINE_PREFIX, SetupTokenStore } from "@/server/auth/setup-token";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";
import { invalidSetupTokenCandidate } from "../helpers/invalid-setup-token";

let db: TestDatabase;
let prisma: PrismaClient;
const lines: string[] = [];
const log = createLogger({ level: "debug", sink: (l) => lines.push(l) });

const PW = "fake-first-user-pass-01"; // valor de prueba
/** Doble local: estos tests no consultan la red. La comprobación real está en la ruta. */
const notBreached = { isBreached: async () => false };

beforeAll(async () => {
  db = await startTestDatabase();
  prisma = new PrismaClient({ datasourceUrl: db.url });
}, 120_000);

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.stop();
});

let printed: string[] = [];
let setup: SetupTokenStore;
const token = () => printed.at(-1)?.split(": ").at(-1) ?? "";
/** Llama al servicio añadiendo el setupToken válido salvo que la entrada ya traiga uno. */
const registerFirstUser = (p: PrismaClient, inp: Record<string, unknown>, l = log) => {
  setup.ensure();
  return register(p, "setupToken" in inp ? inp : { ...inp, setupToken: token() }, l, setup, {
    ...notBreached,
  });
};

beforeEach(async () => {
  lines.length = 0;
  printed = [];
  setup = new SetupTokenStore((l) => printed.push(l));
  await prisma.$executeRawUnsafe(
    'TRUNCATE "AuditLog", "UserPreference", "SpaceMember", "Space", "User" CASCADE',
  );
});

const input = (n: number | string = 1) => ({
  email: `Owner${n}@Example.TEST`,
  password: `${PW}-${n}`,
  displayName: `Owner ${n}`,
});

describe("registro del primer usuario (F1-03)", () => {
  it("crea user admin + Space personal + SpaceMember owner + preferencias + auditoría en una transacción", async () => {
    const u = await registerFirstUser(prisma, input(), log);
    expect(u.email).toBe("owner1@example.test");

    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row.instanceRole).toBe("admin");
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    expect(row.passwordHash).not.toContain(PW);
    expect(await verifyPassword(row.passwordHash, `${PW}-1`)).toBe(true);

    const spaces = await prisma.space.findMany({ where: { ownerId: u.id } });
    expect(spaces).toHaveLength(1);
    expect(spaces[0]).toMatchObject({ id: u.spaceId, type: "personal" });
    expect(
      await prisma.spaceMember.findUnique({
        where: { spaceId_userId: { spaceId: u.spaceId, userId: u.id } },
      }),
    ).toMatchObject({ role: "owner" });
    expect(await prisma.userPreference.findUnique({ where: { userId: u.id } })).toMatchObject({
      theme: "system",
      accentColor: "indigo",
      maxDesktops: 3,
    });
    const audit = await prisma.auditLog.findMany({ where: { userId: u.id } });
    expect(audit.map((a) => a.action)).toEqual(["auth.register"]);
    expect(JSON.stringify(audit)).not.toContain(PW);
  });

  it("segundo registro sin invitación → 403, y no crea nada", async () => {
    await registerFirstUser(prisma, input(1), log);
    await expect(registerFirstUser(prisma, input(2), log)).rejects.toBeInstanceOf(ForbiddenError);
    // mismo correo: mismo 403 y mismo mensaje (sin enumeración)
    const e1 = await registerFirstUser(prisma, input(1), log).catch((e: Error) => e.message);
    const e2 = await registerFirstUser(prisma, input(3), log).catch((e: Error) => e.message);
    expect(e1).toBe(e2);
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.space.count()).toBe(1);
  });

  it("con invitationToken (aún sin F1-09) → 403, también como primer usuario", async () => {
    await expect(
      registerFirstUser(prisma, { ...input(), invitationToken: "fake-invite" }, log),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(await prisma.user.count()).toBe(0);
  });

  it("un usuario borrado lógicamente también cierra el registro", async () => {
    await registerFirstUser(prisma, input(1), log);
    await prisma.user.updateMany({ data: { deletedAt: new Date() } });
    await expect(registerFirstUser(prisma, input(2), log)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("carrera: 8 registros simultáneos → exactamente 1 éxito y 7 × 403", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) => registerFirstUser(prisma, input(`race${i}`), log)),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    const ko = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(ko).toHaveLength(7);
    for (const r of ko) expect(r.reason).toBeInstanceOf(ForbiddenError);
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.space.count()).toBe(1);
    expect(await prisma.userPreference.count()).toBe(1);
  }, 60_000);

  it("entrada no válida → 400 sin tocar la BD", async () => {
    await expect(
      registerFirstUser(prisma, { email: "x", password: "corta", displayName: "" }, log),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await prisma.user.count()).toBe(0);
  });

  it("los logs nunca contienen la contraseña ni el correo", async () => {
    await registerFirstUser(prisma, input(1), log);
    await registerFirstUser(prisma, input(2), log).catch(() => {});
    const all = lines.join("\n");
    expect(lines.length).toBeGreaterThan(0);
    expect(all).not.toContain(PW);
    expect(all.toLowerCase()).not.toContain("owner1@example.test");
  });

  it("QA-28-1/CR: caracteres de control en nombre o correo → 400 sin calcular hash ni tocar la BD", async () => {
    for (const bad of [
      { ...input(), displayName: "a\u0000b" },
      { ...input(), displayName: "a\u001fb" },
      { ...input(), email: "a\u0000b@example.test" },
      { ...input(), password: `${PW}\u0000x` },
      { ...input(), displayName: "\u200b" },
      { ...input(), displayName: "\u202eevil" },
    ]) {
      await expect(registerFirstUser(prisma, bad, log)).rejects.toBeInstanceOf(ValidationError);
    }
    expect(await prisma.user.count()).toBe(0);
  });
});

describe("setupToken (D-032)", () => {
  it("se genera con 32 bytes en base64url y se imprime en una sola línea", () => {
    setup.ensure();
    setup.ensure();
    expect(printed).toHaveLength(1);
    expect(printed[0]?.startsWith(SETUP_TOKEN_LINE_PREFIX)).toBe(true);
    expect(token()).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("sin token, con token incorrecto o de otra longitud → mismo 403, sin crear nada", async () => {
    setup.ensure();
    const real = token();
    // T-1 (issue #32): el candidato de la misma longitud cambia el último carácter
    // («A»→«B», cualquier otro→«A»), así que no coincide aunque el real acabe en «A».
    const mismaLongitud = invalidSetupTokenCandidate(real);
    expect(mismaLongitud).not.toBe(real);
    expect(mismaLongitud).toHaveLength(real.length);
    const msgs: string[] = [];
    for (const t of [undefined, "", "x", mismaLongitud, real + "x"]) {
      const inp = t === undefined ? input() : { ...input(), setupToken: t };
      const e = await register(prisma, inp, log, setup, notBreached).catch((err: Error) => err);
      expect(e).toBeInstanceOf(ForbiddenError);
      msgs.push((e as Error).message);
    }
    expect(new Set(msgs).size).toBe(1);
    expect(await prisma.user.count()).toBe(0);
  });

  it("rechaza el candidato de la misma longitud si el token acaba en A o en otro final", async () => {
    // Finales que sí genera randomBytes(32) en base64url, más otros que el azar no produce.
    // El token se planta con restore(): no cambia la comprobación de register, solo fija el valor.
    const finales = [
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
      "B",
      "a",
      "z",
      "9",
      "-",
      "_",
    ];
    const msgs: string[] = [];
    for (const [i, fin] of finales.entries()) {
      const real = `${"A".repeat(42)}${fin}`;
      setup.restore(real);
      const wrong = invalidSetupTokenCandidate(real);
      expect(wrong).not.toBe(real);
      expect(wrong).toHaveLength(real.length);
      expect(setup.matches(real)).toBe(true);
      expect(setup.matches(wrong)).toBe(false);
      const e = await register(
        prisma,
        { ...input(`edge${i}`), setupToken: wrong },
        log,
        setup,
        notBreached,
      ).catch((err: Error) => err);
      expect(e).toBeInstanceOf(ForbiddenError);
      msgs.push((e as Error).message);
      expect(setup.matches(real)).toBe(true);
      expect(await prisma.user.count()).toBe(0);
    }
    expect(new Set(msgs).size).toBe(1);
  });

  it("con el token correcto funciona y después el token ya no vale (ni tras borrar los usuarios)", async () => {
    setup.ensure();
    const t = token();
    await register(prisma, { ...input(1), setupToken: t }, log, setup, notBreached);
    expect(setup.peek()).toBeNull();
    expect(setup.matches(t)).toBe(false);
    await prisma.$executeRawUnsafe(
      'TRUNCATE "AuditLog", "UserPreference", "SpaceMember", "Space", "User" CASCADE',
    );
    await expect(
      register(prisma, { ...input(2), setupToken: t }, log, setup, notBreached),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(printed).toHaveLength(1); // no se regenera en el mismo proceso
  });

  it("carrera con el MISMO token: 1 éxito y el resto 403", async () => {
    setup.ensure();
    const t = token();
    const rs = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) =>
        register(prisma, { ...input(`t${i}`), setupToken: t }, log, setup, notBreached),
      ),
    );
    expect(rs.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.user.count()).toBe(1);
  }, 60_000);

  it("si la transacción falla, el token vuelve a valer", async () => {
    setup.ensure();
    const t = token();
    const broken = {
      user: { count: async () => 0 },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $executeRaw: async () => 0,
          user: {
            count: async () => 0,
            create: async () => {
              throw new Error("boom");
            },
          },
        }),
    } as unknown as PrismaClient;
    await expect(
      register(broken, { ...input(), setupToken: t }, log, setup, notBreached),
    ).rejects.toThrow("boom");
    expect(setup.matches(t)).toBe(true);
  });

  it("el token no aparece en ninguna línea del logger", async () => {
    setup.ensure();
    const t = token();
    await register(prisma, { ...input(), setupToken: "mal" }, log, setup, notBreached).catch(
      () => {},
    );
    await register(prisma, { ...input(), setupToken: t }, log, setup, notBreached);
    expect(lines.join("\n")).not.toContain(t);
  });
});
