import { describe, expect, it } from "vitest";

import { type AvailabilityInput, computeFreeSlots, dayBoundsUtc, weekdayOf } from "@/lib/availability";
import { zonedToUtc } from "@/lib/time";

const SCL = "America/Santiago";

// Lunes 2026-11-02 (verano, UTC-3). "now" muy anterior para que la anticipación no influya.
function input(overrides: Partial<AvailabilityInput> = {}): AvailabilityInput {
  return {
    date: "2026-11-02",
    timeZone: SCL,
    hours: [{ weekday: 1, opens: "10:00", closes: "12:00" }],
    busy: [],
    durationMinutes: 30,
    bufferMinutes: 0,
    stepMinutes: 30,
    now: new Date("2026-10-01T12:00:00Z"),
    minNoticeHours: 0,
    ...overrides,
  };
}

const times = (data: AvailabilityInput) => computeFreeSlots(data).map((slot) => slot.time);
const at = (date: string, time: string) => zonedToUtc(date, time, SCL);

describe("computeFreeSlots", () => {
  it("genera la grilla dentro del horario y el servicio termina antes del cierre", () => {
    expect(times(input())).toEqual(["10:00", "10:30", "11:00", "11:30"]);
    expect(times(input({ durationMinutes: 45, stepMinutes: 15 }))).toEqual(["10:00", "10:15", "10:30", "10:45", "11:00", "11:15"]);
  });

  it("alinea los inicios a la apertura del bloque", () => {
    expect(times(input({ hours: [{ weekday: 1, opens: "10:15", closes: "11:30" }] }))).toEqual(["10:15", "10:45"]);
  });

  it("respeta la pausa de almuerzo (varios bloques)", () => {
    const hours = [
      { weekday: 1, opens: "10:00", closes: "11:00" },
      { weekday: 1, opens: "15:00", closes: "16:00" },
    ];
    expect(times(input({ hours }))).toEqual(["10:00", "10:30", "15:00", "15:30"]);
  });

  it("día sin horario = sin horas", () => {
    expect(times(input({ date: "2026-11-03" }))).toEqual([]);
  });

  it("excluye lo que choca con una cita (incluido el descanso del candidato)", () => {
    const busy = [{ start: at("2026-11-02", "11:00"), end: at("2026-11-02", "11:40") }];
    // 10:20 ocupa 10:20-11:00 (30 + 10 de descanso): pegada a la cita, no choca.
    // 10:30 ocupa 10:30-11:10: choca. Después de 11:40 no cabe un servicio antes de las 12:00.
    expect(times(input({ busy, stepMinutes: 10, bufferMinutes: 10 }))).toEqual(["10:00", "10:10", "10:20"]);
  });

  it("excluye un bloqueo (vacaciones, trámite)", () => {
    const busy = [{ start: at("2026-11-02", "10:30"), end: at("2026-11-02", "11:30") }];
    expect(times(input({ busy }))).toEqual(["10:00", "11:30"]);
  });

  it("aplica la anticipación mínima", () => {
    const now = at("2026-11-02", "08:10");
    expect(times(input({ now, minNoticeHours: 2 }))).toEqual(["10:30", "11:00", "11:30"]);
  });

  it("no ofrece días pasados ni más allá del máximo de anticipación", () => {
    const now = at("2026-11-02", "08:00");
    expect(times(input({ now, date: "2026-11-01", hours: [{ weekday: 0, opens: "10:00", closes: "12:00" }] }))).toEqual([]);
    expect(times(input({ now, date: "2026-11-09", maxAdvanceDays: 6 }))).toEqual([]);
    expect(times(input({ now, date: "2026-11-09", maxAdvanceDays: 7 }))).toHaveLength(4);
  });

  it("devuelve el instante UTC correcto y lo que ocupa (duración + descanso)", () => {
    const [first] = computeFreeSlots(input({ bufferMinutes: 10 }));
    expect(first?.start.toISOString()).toBe("2026-11-02T13:00:00.000Z");
    expect(first?.end.toISOString()).toBe("2026-11-02T13:40:00.000Z");
  });
});

describe("cambio de horario de Chile", () => {
  const fullDay = (weekday: number) => [{ weekday, opens: "10:00", closes: "19:00" }];

  it("6-sep-2026 (empieza el horario de verano): misma grilla local, UTC-3", () => {
    const slots = computeFreeSlots(input({ date: "2026-09-06", hours: fullDay(0), now: new Date("2026-09-01T12:00:00Z") }));
    expect(slots).toHaveLength(18);
    expect(slots[0]?.time).toBe("10:00");
    expect(slots[0]?.start.toISOString()).toBe("2026-09-06T13:00:00.000Z");
    expect(slots.at(-1)?.time).toBe("18:30");
  });

  it("5-sep-2026 (día anterior, aún invierno): UTC-4", () => {
    const slots = computeFreeSlots(input({ date: "2026-09-05", hours: fullDay(6), now: new Date("2026-09-01T12:00:00Z") }));
    expect(slots).toHaveLength(18);
    expect(slots[0]?.start.toISOString()).toBe("2026-09-05T14:00:00.000Z");
  });

  it("5-abr-2026 (vuelve el horario de invierno): misma grilla local, UTC-4", () => {
    const slots = computeFreeSlots(input({ date: "2026-04-05", hours: fullDay(0), now: new Date("2026-04-01T12:00:00Z") }));
    expect(slots).toHaveLength(18);
    expect(slots[0]?.start.toISOString()).toBe("2026-04-05T14:00:00.000Z");
  });

  it("el día del cambio dura 23 o 25 horas", () => {
    const hours = (date: string) => {
      const { start, end } = dayBoundsUtc(date, SCL);
      return (end.getTime() - start.getTime()) / 3_600_000;
    };
    expect(hours("2026-09-06")).toBe(23);
    expect(hours("2026-04-04")).toBe(25);
    expect(hours("2026-11-02")).toBe(24);
  });

  it("4-abr-2026 (día de 25 horas): no se repiten horas locales", () => {
    const slots = computeFreeSlots(input({ date: "2026-04-04", hours: fullDay(6), now: new Date("2026-04-01T12:00:00Z") }));
    expect(new Set(slots.map((slot) => slot.time)).size).toBe(slots.length);
  });
});

describe("weekdayOf", () => {
  it("usa 0 = domingo como la BD", () => {
    expect(weekdayOf("2026-11-01")).toBe(0);
    expect(weekdayOf("2026-11-02")).toBe(1);
    expect(weekdayOf("2026-11-07")).toBe(6);
  });
});
