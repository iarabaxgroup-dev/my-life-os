import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";
import {
  AUTH_ATTEMPT_LIMIT,
  AUTH_WINDOW_MS,
  decrementRateLimit,
  incrementRateLimit,
  loginIdentityKey,
  overLimit,
  rateWindowStart,
} from "@/server/auth/rate-limit";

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

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "RateLimit"');
});

describe("rate limit atómico (F1-04)", () => {
  it("20 incrementos a la vez suman 20", async () => {
    const now = new Date("2026-11-09T14:21:00.000Z");
    const counts = await Promise.all(
      Array.from({ length: 20 }, () => incrementRateLimit(prisma, "login:ip:203.0.113.8", now)),
    );
    expect(Math.max(...counts)).toBe(20);
    expect(new Set(counts).size).toBe(20);
    const row = await prisma.rateLimit.findUniqueOrThrow({
      where: {
        key_windowStart: { key: "login:ip:203.0.113.8", windowStart: rateWindowStart(now) },
      },
    });
    expect(row.count).toBe(20);
  });

  it("la ventana siguiente empieza en cero y el tope es 5", async () => {
    const now = new Date("2026-11-09T14:21:00.000Z");
    for (let i = 0; i < AUTH_ATTEMPT_LIMIT; i++) {
      expect(overLimit(await incrementRateLimit(prisma, "register:ip:203.0.113.9", now))).toBe(
        false,
      );
    }
    expect(overLimit(await incrementRateLimit(prisma, "register:ip:203.0.113.9", now))).toBe(true);
    const later = new Date(now.getTime() + AUTH_WINDOW_MS);
    expect(overLimit(await incrementRateLimit(prisma, "register:ip:203.0.113.9", later))).toBe(
      false,
    );
  });

  it("un acierto no deja el contador por debajo de cero", async () => {
    const now = new Date("2026-11-09T14:30:00.000Z");
    const key = "login:ip:203.0.113.7";
    await decrementRateLimit(prisma, key, now);
    expect(await incrementRateLimit(prisma, key, now)).toBe(1);
    await decrementRateLimit(prisma, key, now);
    await decrementRateLimit(prisma, key, now);
    const row = await prisma.rateLimit.findFirstOrThrow({ where: { key } });
    expect(row.count).toBe(0);
  });

  it("la clave de identidad no guarda el correo y la ventana vieja se borra", async () => {
    const email = "Ada@Example.TEST";
    const key = loginIdentityKey(email.trim().toLowerCase());
    expect(key).not.toContain("ada@");
    expect(key).not.toContain("Ada");
    expect(key).toBe(loginIdentityKey("ada@example.test"));
    const now = new Date("2026-11-09T14:00:00.000Z");
    await incrementRateLimit(prisma, key, now);
    const later = new Date(now.getTime() + AUTH_WINDOW_MS);
    await incrementRateLimit(prisma, key, later);
    const rows = await prisma.rateLimit.findMany({ where: { key } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.windowStart.toISOString()).toBe(rateWindowStart(later).toISOString());
  });
});
