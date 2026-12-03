import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import writeXlsxFile from "write-excel-file/node";

import type { DailyRow } from "../../src/lib/business-metrics";
import { renderMonthlyReportPdf, toWinAnsi, wrapText } from "../../src/lib/report-pdf";
import {
  buildReportSheets,
  comparisonRange,
  type ExcelAppointment,
  monthlyReport,
  parseReportMonth,
  recentMonths,
  type ReportMonth,
} from "../../src/lib/reports";
import { zonedToUtc } from "../../src/lib/time";

const TZ = "America/Santiago";
const TODAY = "2026-12-03";

describe("meses del reporte", () => {
  it("mes pasado completo y mes en curso hasta hoy", () => {
    expect(parseReportMonth("2026-11", TODAY)).toEqual({ month: "2026-11", from: "2026-11-01", to: "2026-11-30", end: "2026-11-30", partial: false });
    expect(parseReportMonth("2026-12", TODAY)).toEqual({ month: "2026-12", from: "2026-12-01", to: TODAY, end: "2026-12-31", partial: true });
    expect(parseReportMonth("2028-02", "2028-03-10")?.to).toBe("2028-02-29");
  });

  it.each([null, "", "2027-01", "2026-13", "2026-1", "2019-12", "todo", "2026-11-01"])("rechaza %s", (value) => {
    expect(parseReportMonth(value, TODAY)).toBeNull();
  });

  it("compara con el mes anterior completo, o con su mismo tramo si el mes está en curso", () => {
    expect(comparisonRange(parseReportMonth("2026-11", TODAY)!)).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(comparisonRange(parseReportMonth("2026-12", TODAY)!)).toEqual({ from: "2026-11-01", to: "2026-11-03" });
    // 31 de marzo en curso: febrero no tiene 31.
    expect(comparisonRange(parseReportMonth("2026-03", "2026-03-31")!)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });

  it("últimos meses cruzando el año", () => {
    expect(recentMonths("2026-02-15", 4)).toEqual(["2026-02", "2026-01", "2025-12", "2025-11"]);
  });
});

describe("Excel", () => {
  const appointment = (overrides: Partial<ExcelAppointment> = {}): ExcelAppointment => ({
    starts_at: zonedToUtc("2026-11-10", "23:30", TZ).toISOString(),
    status: "no_show",
    price_charged: 12000,
    source: "public",
    clients: { full_name: "Matías Rojas" },
    services: { name: "Corte" },
    ...overrides,
  });

  const [citas, clientes] = buildReportSheets({
    appointments: [appointment(), appointment({ status: "completada", price_charged: null, source: "manual", clients: null })],
    clients: [
      { id: "b", full_name: "Zoe Díaz", phone_e164: "+56922222222", marketing_consent: false },
      { id: "a", full_name: "=HYPERLINK(\"http://x\")", phone_e164: "+56911111111", marketing_consent: true },
    ],
    clientValues: [{ client_id: "b", visits: 3, revenue: 36000, first_visit: "2026-01-05", last_visit: "2026-11-02" }],
    timeZone: TZ,
  });

  it("citas con fecha y hora locales (23:30 en Santiago sigue siendo el día 10)", () => {
    expect(citas!.sheet).toBe("Citas");
    expect(citas!.data[1]).toEqual([
      { value: new Date("2026-11-10T00:00:00Z"), type: Date, format: "dd-mm-yyyy" },
      { value: "23:30", type: String },
      { value: "Matías Rojas", type: String },
      { value: "Corte", type: String },
      { value: "No asistió", type: String },
      { value: 12000, type: Number, format: "$#,##0" },
      { value: "Web", type: String },
    ]);
    expect(citas!.data[2]!.slice(2, 7)).toEqual([
      { value: "", type: String },
      { value: "Corte", type: String },
      { value: "Completada", type: String },
      null,
      { value: "Agendada por ti", type: String },
    ]);
  });

  it("clientes ordenados por nombre, con su resumen o en cero; los nombres van siempre como texto", () => {
    const names = clientes!.data.slice(1).map((row) => (row[0] as { value: string }).value);
    expect(names).toEqual(['=HYPERLINK("http://x")', "Zoe Díaz"]);
    expect(clientes!.data[1]![0]).toEqual({ value: '=HYPERLINK("http://x")', type: String });
    expect(clientes!.data[1]!.slice(2)).toEqual([{ value: "Sí", type: String }, { value: 0, type: Number }, { value: 0, type: Number, format: "$#,##0" }, null, null]);
    expect(clientes!.data[2]!.slice(3, 5)).toEqual([{ value: 3, type: Number }, { value: 36000, type: Number, format: "$#,##0" }]);
  });

  it("genera un .xlsx válido (zip)", async () => {
    const file = await writeXlsxFile([citas!, clientes!]).toBuffer();
    expect(file.subarray(0, 2).toString()).toBe("PK");
  });
});

function day(date: string, values: Partial<DailyRow> = {}): DailyRow {
  return { day: date, appointments: 0, completed: 0, no_shows: 0, cancelled: 0, revenue: 0, expected_revenue: 0, no_show_revenue: 0, ...values };
}

describe("resumen mensual", () => {
  const november = parseReportMonth("2026-11", TODAY)!;
  const input = {
    businessName: "JB Barbería",
    range: november,
    generatedOn: TODAY,
    // Martes 3 y sábado 7 de noviembre.
    daily: [
      day("2026-11-03", { appointments: 4, completed: 4, revenue: 48000, no_shows: 1, no_show_revenue: 12000 }),
      day("2026-11-07", { appointments: 6, completed: 6, revenue: 72000, cancelled: 2 }),
    ],
    previousDaily: [day("2026-10-10", { appointments: 8, completed: 8, revenue: 100000 })],
    services: [
      { name: "Barba", completed: 2, revenue: 20000 },
      { name: "Corte", completed: 8, revenue: 100000 },
      { name: "Sin uso", completed: 0, revenue: 0 },
    ],
    clients: { new_clients: 3, returning_clients: 5 },
  };

  it("indicadores con comparación contra el mes anterior", () => {
    const report = monthlyReport(input);
    expect(report.title).toBe("Reporte de noviembre de 2026");
    expect(report.kpis).toEqual([
      { label: "Ingresos", value: "$120.000", detail: "+20% vs oct" },
      { label: "Cortes completados", value: "10", detail: "+25% vs oct" },
      { label: "Ticket promedio", value: "$12.000", detail: "-4% vs oct" },
      { label: "Inasistencias", value: "1 (9%)", detail: "oct: 0%" },
      { label: "Perdido por inasistencias", value: "$12.000", detail: null },
      { label: "Cancelaciones", value: "2", detail: null },
      { label: "Clientes nuevos / que volvieron", value: "3 / 5", detail: null },
    ]);
  });

  it("servicios por ingresos (sin los que no tuvieron cortes) y días de lunes a domingo", () => {
    const report = monthlyReport(input);
    expect(report.services.rows).toEqual([
      ["Corte", "8", "$100.000", "83%"],
      ["Barba", "2", "$20.000", "17%"],
    ]);
    expect(report.weekdays.rows).toEqual([
      ["Martes", "4", "$48.000"],
      ["Sábado", "6", "$72.000"],
    ]);
  });

  it("mes en curso: lo dice y compara con el mismo tramo; sin mes anterior no inventa cambios", () => {
    const december: ReportMonth = parseReportMonth("2026-12", TODAY)!;
    const report = monthlyReport({ ...input, range: december, previousDaily: [] });
    expect(report.subtitle).toContain("mes en curso, hasta el 3 de diciembre");
    expect(report.kpis.every((kpi) => kpi.detail === null)).toBe(true);
    const withPrevious = monthlyReport({ ...input, range: december });
    expect(withPrevious.kpis[0]!.detail).toBe("+20% vs 1–3 nov");
  });
});

describe("PDF", () => {
  it("texto fuera de WinAnsi se reemplaza en vez de romper el PDF", async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const charset = new Set(font.getCharacterSet());
    expect(toWinAnsi("Corte ✂️ −10% “VIP” ñandú", charset)).toBe('Corte ?? -10% "VIP" ñandú');
    expect(wrapText("uno dos tres cuatro", font, 10, font.widthOfTextAtSize("uno dos", 10))).toEqual(["uno dos", "tres", "cuatro"]);
  });

  it("genera un PDF de una página; con muchos servicios sigue en páginas nuevas", async () => {
    const base = {
      businessName: "Barbería 💈 Ñuñoa",
      range: parseReportMonth("2026-11", TODAY)!,
      generatedOn: TODAY,
      daily: [day("2026-11-03", { appointments: 1, completed: 1, revenue: 10000 })],
      previousDaily: [],
      clients: null,
    };
    const short = await renderMonthlyReportPdf(monthlyReport({ ...base, services: [{ name: "Corte ✂️", completed: 1, revenue: 10000 }] }));
    expect(new TextDecoder().decode(short.subarray(0, 5))).toBe("%PDF-");
    const loaded = await PDFDocument.load(short);
    expect(loaded.getPageCount()).toBe(1);
    expect(loaded.getTitle()).toBe("Reporte de noviembre de 2026");

    const many = Array.from({ length: 80 }, (_, index) => ({ name: `Servicio ${index} con un nombre bastante largo para recortar`, completed: 1, revenue: 1000 }));
    const long = await PDFDocument.load(await renderMonthlyReportPdf(monthlyReport({ ...base, services: many })));
    expect(long.getPageCount()).toBeGreaterThan(1);
  });
});
