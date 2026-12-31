import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_NOTIFICATIONS_LIMIT,
  MAX_NOTIFICATIONS_LIMIT,
  parseListNotificationsQuery,
  parseNotificationPreferencePatch,
} from "@/modules/notifications";
import { isNotificationReadApiPath, isPrivateApiPath } from "@/server/auth/route-policy";
import { isGuardedApiMutation } from "@/server/http/mutation-guard";
import {
  DEFAULT_WORKER_CRON,
  DEFAULT_WORKER_RULES,
  runWorkerTick,
  startWorker,
  type WorkerLogger,
  type WorkerRule,
} from "@/worker/jobs";

const silentLogger: WorkerLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

describe("F1-14 · validación de esquemas y políticas de ruta", () => {
  it("parseListNotificationsQuery acepta unread y limit válidos y rechaza basura", () => {
    expect(parseListNotificationsQuery(new URLSearchParams())).toEqual({
      unreadOnly: false,
      limit: DEFAULT_NOTIFICATIONS_LIMIT,
    });
    expect(parseListNotificationsQuery(new URLSearchParams("unread=true&limit=25"))).toEqual({
      unreadOnly: true,
      limit: 25,
    });
    expect(parseListNotificationsQuery(new URLSearchParams("unread=0&limit=100"))).toEqual({
      unreadOnly: false,
      limit: MAX_NOTIFICATIONS_LIMIT,
    });

    expect(() => parseListNotificationsQuery(new URLSearchParams("unread=quizas"))).toThrow();
    expect(() => parseListNotificationsQuery(new URLSearchParams("limit=0"))).toThrow();
    expect(() => parseListNotificationsQuery(new URLSearchParams("limit=101"))).toThrow();
    expect(() => parseListNotificationsQuery(new URLSearchParams("limit=abc"))).toThrow();
  });

  it("parseNotificationPreferencePatch valida tipo conocido, leadDays y rechaza claves extra", () => {
    expect(
      parseNotificationPreferencePatch({
        type: "finance.subscription",
        enabled: false,
        leadDays: 5,
      }),
    ).toEqual({
      type: "finance.subscription",
      enabled: false,
      leadDays: 5,
    });

    expect(() =>
      parseNotificationPreferencePatch({ type: "desconocido", enabled: true }),
    ).toThrow();
    expect(() =>
      parseNotificationPreferencePatch({
        type: "system.test",
        enabled: true,
        leadDays: -1,
      }),
    ).toThrow();
    expect(() =>
      parseNotificationPreferencePatch({
        type: "system.test",
        enabled: true,
        userId: "01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70",
      }),
    ).toThrow();
  });

  it("rutas de notificaciones clasificadas como privadas y mutaciones bajo D-036", () => {
    const id = "01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70";
    expect(isPrivateApiPath("/api/v1/notifications")).toBe(true);
    expect(isPrivateApiPath("/api/v1/notifications/read-all")).toBe(true);
    expect(isPrivateApiPath("/api/v1/notifications/preferences")).toBe(true);
    expect(isNotificationReadApiPath(`/api/v1/notifications/${id}/read`)).toBe(true);
    expect(isPrivateApiPath(`/api/v1/notifications/${id}/read`)).toBe(true);
    expect(isNotificationReadApiPath(`/api/v1/notifications/${id}/read/extra`)).toBe(false);

    expect(isGuardedApiMutation("/api/v1/notifications", "GET")).toBe(false);
    expect(isGuardedApiMutation("/api/v1/notifications/read-all", "POST")).toBe(true);
    expect(isGuardedApiMutation("/api/v1/notifications/preferences", "PATCH")).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/notifications/${id}/read`, "POST")).toBe(true);
  });
});

describe("F1-14 · worker con node-cron", () => {
  it("runWorkerTick ejecuta el cron vacío por defecto sin errores y aísla fallos de reglas", async () => {
    const fakeDb = {} as never;
    expect(DEFAULT_WORKER_RULES.map((r) => r.name)).toContain("reminders.due");
    const empty = await runWorkerTick(fakeDb, [], new Date("2026-12-30T12:00:00Z"), silentLogger);
    expect(empty.rulesExecuted).toBe(0);
    expect(empty.notificationsCreated).toBe(0);
    expect(empty.errors).toEqual([]);

    const rules: WorkerRule[] = [
      { name: "ok-rule", run: async () => 2 },
      {
        name: "boom-rule",
        run: async () => {
          throw new Error("fallo controlado");
        },
      },
    ];
    const mixed = await runWorkerTick(
      fakeDb,
      rules,
      new Date("2026-12-30T12:05:00Z"),
      silentLogger,
    );
    expect(mixed.rulesExecuted).toBe(2);
    expect(mixed.notificationsCreated).toBe(2);
    expect(mixed.errors).toEqual([{ rule: "boom-rule", message: "fallo controlado" }]);
  });

  it("startWorker arranca y detiene node-cron limpiamente y rechaza cron inválido", async () => {
    const fakeDb = {} as never;
    expect(() =>
      startWorker({ db: fakeDb, cronExpression: "no-es-cron", logger: silentLogger }),
    ).toThrow();

    const worker = startWorker({
      db: fakeDb,
      cronExpression: DEFAULT_WORKER_CRON,
      rules: [],
      logger: silentLogger,
    });
    expect(worker.cronExpression).toBe(DEFAULT_WORKER_CRON);
    const tick = await worker.runOnce();
    expect(tick.rulesExecuted).toBe(0);
    await worker.stop();
  });
});
