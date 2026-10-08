import { describe, expect, it } from "vitest";

import { buildInsights, lostClients, type OverdueRow, overdueClients, sampleLabel, THRESHOLDS, type WeekdayHourRow } from "@/lib/insights";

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

describe("overdueClients / lostClients", () => {
  it("por volver: entre 1,5 y 4 veces su ritmo; desde 4 veces o 180 días es perdido", () => {
    const rows = [
      overdue({ client_id: "a", ratio: 1.4 }),
      overdue({ client_id: "b", ratio: 1.5 }),
      overdue({ client_id: "c", ratio: 4 }),
      overdue({ client_id: "d", ratio: 2, days_since: 181 }),
    ];
    expect(overdueClients(rows).map((row) => row.client_id)).toEqual(["b"]);
    expect(lostClients(rows).map((row) => row.client_id)).toEqual(["c", "d"]);
  });

  it("ordena por probabilidad de volver: ritmo propio, más visitas, menos atrasado", () => {
    const rows = [
      overdue({ client_id: "general", basis: "general", visits: 1, ratio: 1.6 }),
      overdue({ client_id: "pocas-visitas", visits: 2, ratio: 1.6 }),
      overdue({ client_id: "fiel-muy-atrasado", visits: 8, ratio: 3.5 }),
      overdue({ client_id: "fiel-recien", visits: 8, ratio: 1.7 }),
    ];
    expect(overdueClients(rows).map((row) => row.client_id)).toEqual(["fiel-recien", "fiel-muy-atrasado", "pocas-visitas", "general"]);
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

  it("alerta primero si uno de los mejores clientes está atrasado (aunque ya cuente como perdido)", () => {
    const rows = [overdue({ client_id: "vip", full_name: "Matías Rojas", ratio: 5, days_since: 100 }), overdue({ client_id: "otro" })];
    const insights = buildInsights({ weekdayHour: [], overdue: rows, weeks: 0, topClientIds: new Set(["vip"]) });
    expect(insights[0]).toMatchObject({ id: "vip-atrasado", tone: "alerta", title: "Uno de tus mejores clientes está atrasado" });
    expect(insights[0]?.detail).toContain("Matías (lleva 100 días)");
  });

  it("sin mejores clientes atrasados no hay alerta VIP", () => {
    const insights = buildInsights({ weekdayHour: [], overdue: [overdue({ client_id: "otro" })], weeks: 0, topClientIds: new Set(["vip"]) });
    expect(insights.some((insight) => insight.id === "vip-atrasado")).toBe(false);
  });

  it("mejor día solo con al menos 4 semanas de datos", () => {
    const rows = [slot({ weekday: 6, revenue: 300000, available_minutes: 0 }), slot({ weekday: 2, revenue: 100000, available_minutes: 0 })];
    expect(buildInsights({ weekdayHour: rows, overdue: [], weeks: 3 })).toEqual([]);
    expect(buildInsights({ weekdayHour: rows, overdue: [], weeks: 4 })[0]?.title).toBe("Tu mejor día es el sábado: 75% de tus ingresos");
  });
});

describe("sampleLabel", () => {
  it("usa singular con 1 y la unidad correcta", () => {
    expect(sampleLabel(1, "clientes")).toBe("1 cliente");
    expect(sampleLabel(22, "clientes")).toBe("22 clientes");
    expect(sampleLabel(1, "horas")).toBe("1 hora abierta");
    expect(sampleLabel(1200, "citas")).toBe("1.200 citas");
  });
});
