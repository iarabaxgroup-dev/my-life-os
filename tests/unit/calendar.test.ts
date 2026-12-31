import { describe, expect, it } from "vitest";
import {
  createCalendarEventSchema,
  expandEventOccurrences,
  isValidIanaTimeZone,
  listCalendarEventsQuerySchema,
  parseRRule,
  updateCalendarEventSchema,
  type CalendarEventDto,
} from "@/modules/calendar";
import { isCalendarEventDetailApiPath, isPrivateApiPath } from "@/server/auth/route-policy";
import { isGuardedApiMutation } from "@/server/http/mutation-guard";

const SAMPLE_UUID = "22222222-2222-4222-8222-222222222222";

function sampleEvent(overrides: Partial<CalendarEventDto> = {}): CalendarEventDto {
  return {
    id: SAMPLE_UUID,
    spaceId: SAMPLE_UUID,
    title: "Standup diario",
    description: "",
    startAt: "2027-07-05T09:00:00.000Z",
    endAt: "2027-07-05T09:30:00.000Z",
    allDay: false,
    rrule: null,
    exdates: [],
    timezone: "Europe/Madrid",
    categoryId: null,
    color: "#6366f1",
    taskId: null,
    createdAt: "2027-07-01T00:00:00.000Z",
    updatedAt: "2027-07-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("F3-04 · esquemas Zod, rrule, exdates y guardas de /api/v1/calendar/events", () => {
  it("valida eventos, zona horaria IANA y rechaza endAt < startAt, rrule inválida y campos extra", () => {
    expect(isValidIanaTimeZone("Europe/Madrid")).toBe(true);
    expect(isValidIanaTimeZone("UTC")).toBe(true);
    expect(isValidIanaTimeZone("Mars/Olympus")).toBe(false);

    expect(
      createCalendarEventSchema.safeParse({
        title: "Reunión",
        description: "",
        startAt: "2027-07-05T09:00",
        endAt: "2027-07-05T10:00",
        rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=10",
        timezone: "Europe/Madrid",
        color: "#3b82f6",
      }).success,
    ).toBe(true);

    // endAt < startAt -> false
    expect(
      createCalendarEventSchema.safeParse({
        title: "Invertido",
        startAt: "2027-07-05T11:00",
        endAt: "2027-07-05T10:00",
      }).success,
    ).toBe(false);

    // rrule inválida -> false
    expect(
      createCalendarEventSchema.safeParse({
        title: "Mala regla",
        startAt: "2027-07-05T09:00",
        endAt: "2027-07-05T10:00",
        rrule: "FREQ=HOURLY;INTERVAL=0",
      }).success,
    ).toBe(false);

    // Zod .strict() -> false
    expect(
      createCalendarEventSchema.safeParse({
        title: "Extra",
        startAt: "2027-07-05T09:00",
        endAt: "2027-07-05T10:00",
        extra: 123,
      }).success,
    ).toBe(false);

    expect(updateCalendarEventSchema.safeParse({}).success).toBe(false);
    expect(listCalendarEventsQuerySchema.safeParse({ from: "2027-07-01" }).success).toBe(false);
    expect(
      listCalendarEventsQuerySchema.safeParse({
        from: "2027-01-01",
        to: "2029-01-01",
      }).success,
    ).toBe(false);
  });

  it("expande rrule (DAILY, WEEKLY BYDAY, MONTHLY) de forma acotada y excluye exdates", () => {
    expect(parseRRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH;COUNT=6")).not.toBeNull();
    expect(parseRRule("FREQ=DAILY;UNKNOWN=1")).toBeNull();
    expect(parseRRule("FREQ=DAILY;BYDAY=MO")).toBeNull();
    expect(parseRRule("FREQ=MONTHLY;BYDAY=MO")).toBeNull();

    // Evento diario con 1 exdate
    const daily = sampleEvent({
      rrule: "FREQ=DAILY;COUNT=5",
      exdates: ["2027-07-07T09:00:00.000Z"],
    });
    const occs = expandEventOccurrences(
      daily,
      new Date("2027-07-01T00:00:00.000Z"),
      new Date("2027-07-31T23:59:59.999Z"),
    );
    expect(occs.map((o) => o.occurrenceStartAt)).toEqual([
      "2027-07-05T09:00:00.000Z",
      "2027-07-06T09:00:00.000Z",
      "2027-07-08T09:00:00.000Z",
      "2027-07-09T09:00:00.000Z",
    ]);

    // Evento semanal con BYDAY=MO,WE (2027-07-05 es lunes)
    const weekly = sampleEvent({
      rrule: "FREQ=WEEKLY;BYDAY=MO,WE",
    });
    const weekOccs = expandEventOccurrences(
      weekly,
      new Date("2027-07-05T00:00:00.000Z"),
      new Date("2027-07-18T23:59:59.999Z"),
    );
    expect(weekOccs.map((o) => o.occurrenceStartAt.slice(0, 10))).toEqual([
      "2027-07-05",
      "2027-07-07",
      "2027-07-12",
      "2027-07-14",
    ]);

    // Acotamiento duro: maxOccurrences impide expansión infinita
    const bounded = expandEventOccurrences(
      sampleEvent({ rrule: "FREQ=DAILY" }),
      new Date("2027-07-01T00:00:00.000Z"),
      new Date("2028-07-01T00:00:00.000Z"),
      15,
    );
    expect(bounded).toHaveLength(15);
  });

  it("protege /api/v1/calendar/events y :id en route-policy y mutation-guard", () => {
    expect(isPrivateApiPath("/api/v1/calendar/events")).toBe(true);
    expect(isPrivateApiPath(`/api/v1/calendar/events/${SAMPLE_UUID}`)).toBe(true);
    expect(isCalendarEventDetailApiPath(`/api/v1/calendar/events/${SAMPLE_UUID}`)).toBe(true);
    expect(isCalendarEventDetailApiPath("/api/v1/calendar/events/not_hex!")).toBe(false);

    expect(isGuardedApiMutation("/api/v1/calendar/events", "POST")).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/calendar/events/${SAMPLE_UUID}`, "PATCH")).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/calendar/events/${SAMPLE_UUID}`, "DELETE")).toBe(true);
    expect(isGuardedApiMutation("/api/v1/calendar/events", "GET")).toBe(false);
  });
});
