import { describe, expect, it } from "vitest";

import { bookingWindow, isRealDate } from "@/lib/booking-window";

describe("isRealDate", () => {
  it("acepta fechas reales y rechaza inventadas o con otro formato", () => {
    expect(isRealDate("2026-02-28")).toBe(true);
    expect(isRealDate("2028-02-29")).toBe(true);
    expect(isRealDate("2026-02-30")).toBe(false);
    expect(isRealDate("2026-13-01")).toBe(false);
    expect(isRealDate("12-10-2026")).toBe(false);
    expect(isRealDate(["2026-10-12"])).toBe(false);
  });
});

describe("bookingWindow", () => {
  const today = "2026-10-08";

  it("primera página: desde hoy, sin página anterior", () => {
    expect(bookingWindow(today, 30, undefined, 21)).toEqual({ from: today, days: 21, previous: null, next: "2026-10-29" });
  });

  it("última página: no pasa del límite del barbero (hoy + 30 = 7 nov)", () => {
    expect(bookingWindow(today, 30, "2026-10-29", 21)).toEqual({ from: "2026-10-29", days: 10, previous: today, next: null });
  });

  it("límite corto: una sola página con hoy incluido", () => {
    expect(bookingWindow(today, 3, undefined, 21)).toEqual({ from: today, days: 4, previous: null, next: null });
  });

  it("ignora un 'desde' fuera de rango o inventado en la URL", () => {
    expect(bookingWindow(today, 30, "2026-10-01", 21).from).toBe(today);
    expect(bookingWindow(today, 30, "2027-01-01", 21).from).toBe(today);
    expect(bookingWindow(today, 30, "2026-10-99", 21).from).toBe(today);
  });

  it("página anterior retrocede una página completa sin pasar de hoy", () => {
    expect(bookingWindow(today, 365, "2026-11-19", 21).previous).toBe("2026-10-29");
    expect(bookingWindow(today, 365, "2026-10-20", 21).previous).toBe(today);
  });
});
