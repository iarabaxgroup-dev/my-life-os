import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  InvalidAppearanceError,
  loadAppearance,
  saveAppearance,
} from "@/server/preferences/appearance";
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

describe("persistencia de la apariencia en BD (F1-10)", () => {
  it("guarda y relee tema y acento, y rechaza valores no válidos", async () => {
    const u = await prisma.user.create({
      data: { email: "tema@test.local", passwordHash: "x", displayName: "T" },
    });
    expect(await loadAppearance(prisma, u.id)).toEqual({ theme: "system", accent: "indigo" });

    await saveAppearance(prisma, u.id, { theme: "dark", accent: "emerald" });
    expect(await loadAppearance(prisma, u.id)).toEqual({ theme: "dark", accent: "emerald" });
    const row = await prisma.userPreference.findUniqueOrThrow({ where: { userId: u.id } });
    expect(row).toMatchObject({ theme: "dark", accentColor: "#047857" });

    await saveAppearance(prisma, u.id, { theme: "light", accent: "rose" });
    expect(await loadAppearance(prisma, u.id)).toEqual({ theme: "light", accent: "rose" });

    await expect(saveAppearance(prisma, u.id, { theme: "x", accent: "rose" })).rejects.toThrow(
      InvalidAppearanceError,
    );
    expect(await loadAppearance(prisma, u.id)).toEqual({ theme: "light", accent: "rose" });
  });
});
