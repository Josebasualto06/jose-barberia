import { describe, expect, it } from "vitest";

import { buildInsights, type OverdueRow, overdueClients, THRESHOLDS, type WeekdayHourRow } from "@/lib/insights";

function slot(overrides: Partial<WeekdayHourRow>): WeekdayHourRow {
  return { weekday: 4, hour: 18, days: 8, appointments: 0, completed: 0, no_shows: 0, revenue: 0, available_minutes: 480, booked_minutes: 0, ...overrides };
}

function overdue(overrides: Partial<OverdueRow>): OverdueRow {
  return {
    client_id: "x",
    full_name: "Matías Rojas",
    phone_e164: "+56911111111",
    marketing_consent: false,
    visits: 4,
    last_visit: "2026-08-01",
    expected_interval_days: 20,
    basis: "personal",
    days_since: 40,
    ratio: 2,
    ...overrides,
  };
}

describe("overdueClients", () => {
  it("incluye desde 1,5 veces su intervalo y hasta 180 días", () => {
    const rows = [overdue({ ratio: 1.4 }), overdue({ ratio: 1.5 }), overdue({ ratio: 5, days_since: 181 })];
    expect(overdueClients(rows)).toHaveLength(1);
  });
});

describe("buildInsights", () => {
  it("sin datos no inventa nada", () => {
    expect(buildInsights({ weekdayHour: [], overdue: [], weeks: 0 })).toEqual([]);
  });

  it("une horas llenas contiguas en una franja (jueves 18–20 h)", () => {
    const insights = buildInsights({
      weekdayHour: [slot({ hour: 18, booked_minutes: 432 }), slot({ hour: 19, booked_minutes: 408 })],
      overdue: [],
      weeks: 0,
    });
    expect(insights.map((insight) => insight.title)).toContain("Jueves 18–20 h: 88% ocupado");
  });

  it("no opina sobre franjas con pocos datos (menos de 4 semanas abiertas)", () => {
    const insights = buildInsights({
      weekdayHour: [slot({ available_minutes: THRESHOLDS.slotMinMinutes - 60, booked_minutes: 179 })],
      overdue: [],
      weeks: 0,
    });
    expect(insights).toEqual([]);
  });

  it("detecta horas flojas", () => {
    const insights = buildInsights({ weekdayHour: [slot({ weekday: 2, hour: 10, booked_minutes: 48 })], overdue: [], weeks: 0 });
    expect(insights[0]?.title).toBe("Martes 10–11 h: solo 10% ocupado");
  });

  it("alerta de inasistencias solo con muestra suficiente y el doble de la tasa general", () => {
    const base = [
      slot({ weekday: 1, hour: 10, appointments: 12, no_shows: 4, available_minutes: 0 }),
      slot({ weekday: 3, hour: 10, appointments: 40, no_shows: 1, available_minutes: 0 }),
    ];
    const insights = buildInsights({ weekdayHour: base, overdue: [], weeks: 0 });
    expect(insights.map((insight) => insight.id)).toContain("inasistencias-1");

    const small = [slot({ weekday: 1, hour: 10, appointments: 5, no_shows: 3, available_minutes: 0 })];
    expect(buildInsights({ weekdayHour: small, overdue: [], weeks: 0 })).toEqual([]);
  });

  it("clientes por volver con confianza según la base del intervalo", () => {
    const personal = buildInsights({ weekdayHour: [], overdue: [overdue({}), overdue({ full_name: "Vicente" })], weeks: 0 });
    expect(personal[0]).toMatchObject({ id: "por-volver", sampleSize: 2, confidence: "alta" });

    const general = buildInsights({ weekdayHour: [], overdue: [overdue({ basis: "general", visits: 1 })], weeks: 0 });
    expect(general[0]?.confidence).toBe("baja");
  });

  it("mejor día solo con al menos 4 semanas de datos", () => {
    const rows = [slot({ weekday: 6, revenue: 300000, available_minutes: 0 }), slot({ weekday: 2, revenue: 100000, available_minutes: 0 })];
    expect(buildInsights({ weekdayHour: rows, overdue: [], weeks: 3 })).toEqual([]);
    expect(buildInsights({ weekdayHour: rows, overdue: [], weeks: 4 })[0]?.title).toBe("Tu mejor día es el sábado: 75% de tus ingresos");
  });
});
