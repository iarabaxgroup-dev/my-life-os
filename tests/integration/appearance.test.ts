import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ValidationError } from "@/core/errors";
import { loadAppearance, saveAppearance } from "@/server/preferences/appearance";
import { ACCENTS } from "@/ui/tokens";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

let db: TestDatabase;
let prisma: PrismaClient;

beforeAll(async () => {
  db = await startTestDatabase();
  prisma = new PrismaClient({ datasourceUrl: db.url });
}, 120_000);

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.stop();
});

const user = (email: string) =>
  prisma.user.create({ data: { email, passwordHash: "x", displayName: "T" } });

describe("persistencia de la apariencia en BD (F1-10)", () => {
  it("guarda la CLAVE del acento y rechaza valores no válidos sin tocar la BD", async () => {
    const u = await user("tema@test.local");
    const ctx = { userId: u.id };
    const std = { appearanceStyle: "standard" };
    expect(await loadAppearance(prisma, ctx)).toEqual({
      theme: "system",
      accent: "indigo",
      ...std,
    });

    await saveAppearance(prisma, ctx, { theme: "dark", accent: "emerald" });
    expect(await loadAppearance(prisma, ctx)).toEqual({ theme: "dark", accent: "emerald", ...std });
    const row = await prisma.userPreference.findUniqueOrThrow({ where: { userId: u.id } });
    expect(row).toMatchObject({ theme: "dark", accentColor: "emerald" });

    for (const bad of [
      { theme: "x", accent: "rose" },
      { theme: "light", accent: "#be123c" },
      { theme: "light", accent: "magenta" },
    ]) {
      await expect(saveAppearance(prisma, ctx, bad)).rejects.toBeInstanceOf(ValidationError);
    }
    expect(await loadAppearance(prisma, ctx)).toEqual({ theme: "dark", accent: "emerald", ...std });
  });

  it("el default de BD es 'indigo'", async () => {
    const u = await user("default@test.local");
    const p = await prisma.userPreference.create({ data: { userId: u.id } });
    expect(p.accentColor).toBe("indigo");
  });

  it("el CHECK de BD rechaza un acento fuera de ACCENTS (también con SQL directo)", async () => {
    const u = await user("check@test.local");
    await expect(
      prisma.userPreference.create({ data: { userId: u.id, accentColor: "#4f46e5" } }),
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`INSERT INTO "UserPreference" ("userId", "accentColor", "updatedAt") VALUES (${u.id}::uuid, 'magenta', now())`,
    ).rejects.toThrow(/check constraint|23514/i);
  });

  it("la lista del CHECK coincide con ACCENTS", async () => {
    const rows = await prisma.$queryRaw<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conname = 'UserPreference_accentColor_check'`;
    const def = rows[0]?.def ?? "";
    const keys = [...def.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    expect(keys).toEqual(Object.keys(ACCENTS).sort());
    const sql = readFileSync(
      "prisma/migrations/20261102170000_accent_color_key/migration.sql",
      "utf8",
    );
    for (const k of Object.keys(ACCENTS)) {
      expect(sql).toContain(`WHEN '${ACCENTS[k as keyof typeof ACCENTS].hex}' THEN '${k}'`);
    }
  });
});
