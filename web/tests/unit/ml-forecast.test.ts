import { describe, expect, it } from "vitest";

import { noShowRisk, parseRunMetrics, poissonQuantile, summarizeForecast } from "../../src/lib/ml-forecast";

describe("poissonQuantile", () => {
  it("coincide con valores conocidos de la Poisson", () => {
    // Poisson(5): P(X ≤ 2) = 0,125 y P(X ≤ 7) = 0,867, P(X ≤ 8) = 0,932.
    expect(poissonQuantile(5, 0.1)).toBe(2);
    expect(poissonQuantile(5, 0.9)).toBe(8);
    // Poisson(0,1): P(X = 0) = 0,905 ≥ 0,9.
    expect(poissonQuantile(0.1, 0.9)).toBe(0);
  });

  it("media cero o inválida = 0", () => {
    expect(poissonQuantile(0, 0.9)).toBe(0);
    expect(poissonQuantile(Number.NaN, 0.9)).toBe(0);
  });
});

describe("summarizeForecast", () => {
  const rows = [
    { date: "2026-12-05", hour: 10, predicted_bookings: 0.5 },
    { date: "2026-12-04", hour: 10, predicted_bookings: 1 },
    { date: "2026-12-04", hour: 18, predicted_bookings: 2.5 },
    { date: "2026-12-04", hour: 19, predicted_bookings: 1.5 },
    { date: "2026-12-05", hour: 18, predicted_bookings: 0.7 },
  ];

  it("suma por día, ordena por fecha, marca la hora más movida y cruza con lo agendado", () => {
    const days = summarizeForecast(rows, { "2026-12-04": 3 });
    expect(days.map((day) => [day.date, day.expected, day.peakHour, day.booked])).toEqual([
      ["2026-12-04", 5, 18, 3],
      ["2026-12-05", 1.2, 18, 0],
    ]);
    expect(days[0]).toMatchObject({ low: 2, high: 8 });
  });

  it("sin filas no hay días", () => {
    expect(summarizeForecast([], {})).toEqual([]);
  });
});

describe("parseRunMetrics (jsonb escrito por Python)", () => {
  it("lee motivos, tasa base y la mejora del modelo correspondiente", () => {
    const metrics = { reasons: ["Faltan datos."], base_rate: 0.07, skill: 0.037, improvement: 0.32 };
    expect(parseRunMetrics("noshow", metrics)).toEqual({ reasons: ["Faltan datos."], baseRate: 0.07, gain: 0.037 });
    expect(parseRunMetrics("demand", metrics).gain).toBe(0.32);
  });

  it("tolera campos ausentes o con otra forma", () => {
    expect(parseRunMetrics("noshow", null)).toEqual({ reasons: [], baseRate: null, gain: null });
    expect(parseRunMetrics("demand", { reasons: "x", improvement: "alto" })).toEqual({ reasons: [], baseRate: null, gain: null });
  });
});

describe("noShowRisk", () => {
  it("alto si es al menos el doble de lo normal y no menos de 15%", () => {
    expect(noShowRisk(0.16, 0.07)).toEqual({ percent: 16, basePercent: 7, high: true });
    expect(noShowRisk(0.12, 0.07).high).toBe(false); // menos del 15%
    expect(noShowRisk(0.2, 0.12).high).toBe(false); // menos del doble
    expect(noShowRisk(0.15, null)).toEqual({ percent: 15, basePercent: null, high: true });
  });
});
