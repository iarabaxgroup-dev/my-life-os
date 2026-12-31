import { describe, expect, it } from "vitest";
import {
  createReminderSchema,
  listRemindersQuerySchema,
  updateReminderSchema,
} from "@/modules/reminders";
import { isPrivateApiPath, isReminderDetailApiPath } from "@/server/auth/route-policy";
import { isGuardedApiMutation } from "@/server/http/mutation-guard";
import { reminderDedupeKey } from "@/worker/jobs";

const SAMPLE_UUID = "11111111-1111-4111-8111-111111111111";

describe("F3-03 · esquemas Zod y guardas de /api/v1/reminders", () => {
  it("valida creación de recordatorio personalizado y de tarea", () => {
    const custom = createReminderSchema.safeParse({
      title: "Pagar recibo de luz",
      remindAt: "2027-08-01T09:00",
    });
    expect(custom.success).toBe(true);
    if (custom.success) {
      expect(custom.data.entityType).toBe("custom");
    }

    const taskRem = createReminderSchema.safeParse({
      title: "Entregar memoria",
      entityType: "task",
      entityId: SAMPLE_UUID,
      remindAt: "2027-08-01T09:00:00.000Z",
    });
    expect(taskRem.success).toBe(true);
  });

  it("rechaza campos extra (.strict()), combinaciones inválidas de entityType/entityId y fechas malas", () => {
    expect(
      createReminderSchema.safeParse({
        title: "Ok",
        remindAt: "2027-08-01T09:00",
        extra: true,
      }).success,
    ).toBe(false);

    expect(
      createReminderSchema.safeParse({
        title: "Custom con entityId",
        entityType: "custom",
        entityId: SAMPLE_UUID,
        remindAt: "2027-08-01T09:00",
      }).success,
    ).toBe(false);

    expect(
      createReminderSchema.safeParse({
        title: "Tarea sin entityId",
        entityType: "task",
        remindAt: "2027-08-01T09:00",
      }).success,
    ).toBe(false);

    expect(
      createReminderSchema.safeParse({
        title: "Fecha inválida",
        remindAt: "mañana",
      }).success,
    ).toBe(false);

    expect(updateReminderSchema.safeParse({}).success).toBe(false);
    expect(listRemindersQuerySchema.safeParse({ unknown: "1" }).success).toBe(false);
  });

  it("protege /api/v1/reminders y /api/v1/reminders/:id en route-policy y mutation-guard", () => {
    expect(isPrivateApiPath("/api/v1/reminders")).toBe(true);
    expect(isPrivateApiPath(`/api/v1/reminders/${SAMPLE_UUID}`)).toBe(true);
    expect(isReminderDetailApiPath(`/api/v1/reminders/${SAMPLE_UUID}`)).toBe(true);
    expect(isReminderDetailApiPath(`/api/v1/reminders/${SAMPLE_UUID}/extra`)).toBe(false);
    expect(isReminderDetailApiPath("/api/v1/reminders/not_hex_id!")).toBe(false);

    expect(isGuardedApiMutation("/api/v1/reminders", "POST")).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/reminders/${SAMPLE_UUID}`, "PATCH")).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/reminders/${SAMPLE_UUID}`, "DELETE")).toBe(true);
    expect(isGuardedApiMutation("/api/v1/reminders", "GET")).toBe(false);

    const ts = new Date("2027-08-01T09:00:00.000Z");
    expect(reminderDedupeKey(SAMPLE_UUID, ts)).toBe(`reminder:${SAMPLE_UUID}:${ts.getTime()}`);
  });
});
