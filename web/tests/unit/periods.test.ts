import { describe, expect, it } from "vitest";

import { daysBetween, delta, periodStart } from "@/lib/periods";

describe("periodStart (períodos alineados a unidades completas)", () => {
  it("30 días: hoy y los 29 anteriores", () => {
    expect(periodStart("2026-10-07", 30)).toBe("2026-09-08");
  });

  it("3 meses: parte un lunes, 12 semanas antes de la semana actual", () => {
    // 7-oct-2026 es miércoles: su lunes es 5-oct; 12 semanas antes = 13-jul (lunes).
    expect(periodStart("2026-10-07", 90)).toBe("2026-07-13");
    expect(new Date("2026-07-13T12:00:00Z").getUTCDay()).toBe(1);
    expect(periodStart("2026-10-05", 90)).toBe("2026-07-13");
  });

  it("12 meses: primer día del mes, 11 meses antes", () => {
    expect(periodStart("2026-10-07", 365)).toBe("2025-11-01");
    expect(periodStart("2026-01-15", 365)).toBe("2025-02-01");
  });
});

describe("delta y daysBetween", () => {
  it("sin base de comparación no inventa porcentajes", () => {
    expect(delta({ value: 10, previous: null })).toBeNull();
    expect(delta({ value: 10, previous: 0 })).toBeNull();
    expect(delta({ value: 15, previous: 10 })).toBeCloseTo(0.5);
  });

  it("cuenta días entre fechas locales", () => {
    expect(daysBetween("2026-07-13", "2026-10-07")).toBe(86);
  });
});
