/**
 * Reportes descargables: Excel de citas y clientes, y resumen mensual (PDF).
 * Funciones puras; la carga está en report-data.ts y el dibujo del PDF en report-pdf.ts.
 */
import type { SheetData } from "write-excel-file/node";

import { type AppointmentStatus, STATUS_LABELS } from "@/lib/appointments";
import { type DailyRow, summarize } from "@/lib/business-metrics";
import { formatCLP } from "@/lib/money";
import { formatLocalDate, utcToZonedParts, WEEKDAY_DISPLAY_ORDER, WEEKDAYS } from "@/lib/time";

// ---------------------------------------------------------------- meses

/** from/to: lo que cuenta para el resumen (hasta hoy si el mes está en curso); end: último día del mes. */
export type ReportMonth = { month: string; from: string; to: string; end: string; partial: boolean };

function monthEnd(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(year, number, 0)).getUTCDate()).padStart(2, "0")}`;
}

export function previousMonth(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 2, 1)).toISOString().slice(0, 7);
}

/** "2026-11" -> rango del mes; el mes en curso llega hasta hoy. Null si no es válido o es futuro. */
export function parseReportMonth(value: string | null | undefined, today: string): ReportMonth | null {
  if (!value || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value) || value < "2020-01" || value > today.slice(0, 7)) return null;
  const end = monthEnd(value);
  return { month: value, from: `${value}-01`, to: end < today ? end : today, end, partial: end >= today };
}

/** Con qué se compara: el mes anterior completo, o su mismo tramo (1 al día de hoy) si el mes está en curso. */
export function comparisonRange(range: ReportMonth): { from: string; to: string } {
  const previous = previousMonth(range.month);
  const end = monthEnd(previous);
  const sameDay = `${previous}-${range.to.slice(8, 10)}`;
  return { from: `${previous}-01`, to: range.partial && sameDay < end ? sameDay : end };
}

/** Valor de ?mes= para el Excel de todo el historial. */
export const ALL_HISTORY = "todo";

export function recentMonths(today: string, count = 12): string[] {
  const months = [today.slice(0, 7)];
  while (months.length < count) months.push(previousMonth(months[months.length - 1]!));
  return months;
}

export const monthLabel = (month: string) => formatLocalDate(`${month}-01`, { month: "long", year: "numeric" });
const monthShort = (month: string) => formatLocalDate(`${month}-01`, { month: "short" }).replace(".", "");

// ---------------------------------------------------------------- Excel

export type ExcelAppointment = {
  starts_at: string;
  status: string;
  price_charged: number | null;
  source: string;
  clients: { full_name: string } | null;
  services: { name: string } | null;
};
export type ExcelClient = { id: string; full_name: string; phone_e164: string | null; marketing_consent: boolean };
export type ClientValue = { client_id: string; visits: number; revenue: number; first_visit: string; last_visit: string };

export type ReportSheet = { sheet: string; data: SheetData; columns: { width: number }[]; stickyRowsCount: number };

const header = (labels: string[]) => labels.map((value) => ({ value, fontWeight: "bold" as const }));
// Fecha local a medianoche UTC: Excel no tiene zona horaria y la librería convierte con getTime().
const dateCell = (date: string) => ({ value: new Date(`${date}T00:00:00Z`), type: Date, format: "dd-mm-yyyy" });
const moneyCell = (amount: number | null) => (amount === null ? null : { value: amount, type: Number, format: "$#,##0" });
const numberCell = (value: number) => ({ value, type: Number });
// Siempre como texto: un nombre que empiece con "=" no se vuelve fórmula.
const textCell = (value: string) => ({ value, type: String });

/**
 * Hoja "Citas" (del período) y hoja "Clientes" (activos: sin anonimizados ni bloqueados, que
 * quedan fuera de toda lista). Sin notas: el archivo puede terminar en manos de un contador.
 */
export function buildReportSheets(input: {
  appointments: ExcelAppointment[];
  clients: ExcelClient[];
  clientValues: ClientValue[];
  timeZone: string;
}): ReportSheet[] {
  const citas: SheetData = [
    header(["Fecha", "Hora", "Cliente", "Servicio", "Estado", "Precio", "Origen"]),
    ...input.appointments.map((appointment) => {
      const local = utcToZonedParts(appointment.starts_at, input.timeZone);
      return [
        dateCell(local.date),
        textCell(local.time),
        textCell(appointment.clients?.full_name ?? ""),
        textCell(appointment.services?.name ?? ""),
        textCell(STATUS_LABELS[appointment.status as AppointmentStatus] ?? appointment.status),
        moneyCell(appointment.price_charged),
        textCell(appointment.source === "public" ? "Web" : "Agendada por ti"),
      ];
    }),
  ];

  const values = new Map(input.clientValues.map((value) => [value.client_id, value]));
  const clientes: SheetData = [
    header(["Nombre", "Teléfono", "Acepta promociones", "Visitas completadas", "Total gastado", "Primera visita", "Última visita"]),
    ...[...input.clients]
      .sort((a, b) => a.full_name.localeCompare(b.full_name, "es"))
      .map((client) => {
        const value = values.get(client.id);
        return [
          textCell(client.full_name),
          textCell(client.phone_e164 ?? ""),
          textCell(client.marketing_consent ? "Sí" : "No"),
          numberCell(value?.visits ?? 0),
          moneyCell(value?.revenue ?? 0),
          value ? dateCell(value.first_visit) : null,
          value ? dateCell(value.last_visit) : null,
        ];
      }),
  ];

  return [
    { sheet: "Citas", data: citas, columns: [12, 7, 28, 22, 13, 11, 16].map((width) => ({ width })), stickyRowsCount: 1 },
    { sheet: "Clientes", data: clientes, columns: [28, 16, 12, 12, 13, 13, 13].map((width) => ({ width })), stickyRowsCount: 1 },
  ];
}

export function reportFileName(kind: "excel" | "pdf", period: string): string {
  return `jb-reporte-${period}.${kind === "excel" ? "xlsx" : "pdf"}`;
}

// ---------------------------------------------------------------- resumen mensual

export type ServiceRow = { name: string; completed: number; revenue: number };
export type Table = { headers: string[]; rows: string[][]; align: ("left" | "right")[] };
export type MonthlyReport = {
  title: string;
  subtitle: string;
  kpis: { label: string; value: string; detail: string | null }[];
  services: Table;
  weekdays: Table;
  footnotes: string[];
};

const pct = (value: number) => `${Math.round(value * 100)}%`;

function change(current: number, previous: number, versus: string): string | null {
  if (previous <= 0) return null;
  const delta = (current - previous) / previous;
  return `${delta >= 0 ? "+" : "-"}${pct(Math.abs(delta))} vs ${versus}`;
}

/** Contenido del PDF mensual, solo con agregados: ningún dato personal de clientes. */
export function monthlyReport(input: {
  businessName: string;
  range: ReportMonth;
  generatedOn: string;
  daily: DailyRow[];
  previousDaily: DailyRow[];
  services: ServiceRow[];
  clients: { new_clients: number; returning_clients: number } | null;
}): MonthlyReport {
  const { range } = input;
  const current = summarize(input.daily);
  const previous = summarize(input.previousDaily);
  const previousShort = monthShort(previousMonth(range.month));
  const versus = range.partial ? `1–${Number(range.to.slice(8, 10))} ${previousShort}` : previousShort;

  const kpis = [
    { label: "Ingresos", value: formatCLP(current.revenue), detail: change(current.revenue, previous.revenue, versus) },
    { label: "Cortes completados", value: String(current.completed), detail: change(current.completed, previous.completed, versus) },
    {
      label: "Ticket promedio",
      value: formatCLP(Math.round(current.avgTicket)),
      detail: change(current.avgTicket, previous.avgTicket, versus),
    },
    {
      label: "Inasistencias",
      value: `${current.noShows} (${pct(current.noShowRate)})`,
      detail: previous.attended > 0 ? `${versus}: ${pct(previous.noShowRate)}` : null,
    },
    { label: "Perdido por inasistencias", value: formatCLP(current.noShowRevenue), detail: null },
    { label: "Cancelaciones", value: String(current.cancelled), detail: null },
    {
      label: "Clientes nuevos / que volvieron",
      value: `${input.clients?.new_clients ?? 0} / ${input.clients?.returning_clients ?? 0}`,
      detail: null,
    },
  ];

  const services = input.services
    .filter((service) => Number(service.completed) > 0)
    .sort((a, b) => Number(b.revenue) - Number(a.revenue));
  const serviceTotal = services.reduce((sum, service) => sum + Number(service.revenue), 0);

  const byWeekday = new Map<number, { completed: number; revenue: number }>();
  for (const row of input.daily) {
    const weekday = new Date(`${row.day}T12:00:00Z`).getUTCDay();
    const entry = byWeekday.get(weekday) ?? { completed: 0, revenue: 0 };
    entry.completed += Number(row.completed);
    entry.revenue += Number(row.revenue);
    byWeekday.set(weekday, entry);
  }

  const until = range.partial ? ` (mes en curso, hasta el ${formatLocalDate(range.to, { day: "numeric", month: "long" })})` : "";
  return {
    title: `Reporte de ${monthLabel(range.month)}`,
    subtitle: `${input.businessName}${until} · generado el ${formatLocalDate(input.generatedOn, { day: "numeric", month: "long", year: "numeric" })}`,
    kpis,
    services: {
      headers: ["Servicio", "Cortes", "Ingresos", "% del total"],
      align: ["left", "right", "right", "right"],
      rows: services.map((service) => [
        service.name,
        String(service.completed),
        formatCLP(Number(service.revenue)),
        serviceTotal > 0 ? pct(Number(service.revenue) / serviceTotal) : "—",
      ]),
    },
    weekdays: {
      headers: ["Día", "Cortes", "Ingresos"],
      align: ["left", "right", "right"],
      rows: WEEKDAY_DISPLAY_ORDER.flatMap((weekday) => {
        const entry = byWeekday.get(weekday);
        return entry && entry.completed > 0 ? [[WEEKDAYS[weekday], String(entry.completed), formatCLP(entry.revenue)]] : [];
      }),
    },
    footnotes: [
      "Ingresos, cortes y ticket: solo citas completadas, con el precio cobrado.",
      "Inasistencias: % de las citas que debían atenderse. Perdido: precio de esas citas.",
      "Este reporte solo tiene totales: no incluye nombres ni datos de contacto de clientes.",
    ],
  };
}
