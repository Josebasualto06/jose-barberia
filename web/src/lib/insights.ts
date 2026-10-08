import { WEEKDAYS } from "@/lib/time";

/**
 * Ideas accionables a partir de las métricas. Reglas estadísticas simples (no ML):
 * cada una exige un mínimo de datos y declara en cuántos casos se basa y su
 * confianza. Con pocos datos es preferible no decir nada que inventar un patrón.
 */

export type WeekdayHourRow = {
  weekday: number;
  hour: number;
  days: number;
  appointments: number;
  completed: number;
  no_shows: number;
  revenue: number;
  available_minutes: number;
  booked_minutes: number;
};

export type OverdueRow = {
  client_id: string;
  full_name: string;
  phone_e164: string;
  marketing_consent: boolean;
  visits: number;
  last_visit: string;
  expected_interval_days: number;
  basis: string;
  days_since: number;
  ratio: number;
};

export type Confidence = "alta" | "media" | "baja";

export type Insight = {
  id: string;
  tone: "oportunidad" | "alerta" | "logro";
  title: string;
  detail: string;
  sampleSize: number;
  sampleUnit: SampleUnit;
  confidence: Confidence;
};

export type SampleUnit = "clientes" | "horas" | "citas" | "semanas";

const SAMPLE_WORDS: Record<SampleUnit, [string, string]> = {
  clientes: ["cliente", "clientes"],
  horas: ["hora abierta", "horas abiertas"],
  citas: ["cita", "citas"],
  semanas: ["semana", "semanas"],
};

export function sampleLabel(size: number, unit: SampleUnit): string {
  return `${new Intl.NumberFormat("es-CL").format(size)} ${SAMPLE_WORDS[unit][size === 1 ? 0 : 1]}`;
}

export const THRESHOLDS = {
  /** Retraso respecto al intervalo habitual para considerar "por volver". */
  overdueRatio: 1.5,
  /** Desde 4 veces su ritmo (o 180 días) se considera perdido: un mensaje uno a uno rara vez lo recupera. */
  lostRatio: 4,
  overdueMaxDays: 180,
  /** Minutos abiertos mínimos de una franja (≈ 4 semanas de 1 hora) para opinar sobre ella. */
  slotMinMinutes: 4 * 60,
  busyOccupancy: 0.8,
  quietOccupancy: 0.3,
  noShowMinAppointments: 30,
  noShowMinCases: 3,
  noShowFactor: 2,
  bestDayMinWeeks: 4,
} as const;

const pct = (value: number) => `${Math.round(value * 100)}%`;
const hourRange = (from: number, to: number) => `${from}–${to} h`;

const isLost = (row: OverdueRow) => row.ratio >= THRESHOLDS.lostRatio || row.days_since > THRESHOLDS.overdueMaxDays;

/**
 * Recuperables: entre 1,5 y 4 veces su ritmo. Ordenados por probabilidad de volver:
 * ritmo propio (más confiable) primero, luego más visitas, luego menos atrasados.
 */
export function overdueClients(rows: OverdueRow[]): OverdueRow[] {
  return rows
    .filter((row) => row.ratio >= THRESHOLDS.overdueRatio && !isLost(row))
    .sort(
      (a, b) =>
        Number(b.basis === "personal") - Number(a.basis === "personal") || b.visits - a.visits || a.ratio - b.ratio,
    );
}

/** Clientes que ya no vienen hace mucho (más de 4 veces su ritmo o más de 180 días). */
export function lostClients(rows: OverdueRow[]): OverdueRow[] {
  return rows.filter(isLost);
}

function overdueConfidence(rows: OverdueRow[]): Confidence {
  const solid = rows.filter((row) => row.basis === "personal" && row.visits >= 3).length;
  if (solid >= rows.length / 2) return "alta";
  return rows.some((row) => row.basis === "personal") ? "media" : "baja";
}

type Window = {
  weekday: number;
  from: number;
  to: number;
  occupancy: number;
  minutes: number;
};

/** Une horas contiguas del mismo día que cumplen la condición (ej. 18 y 19 -> "18–20 h"). */
function windows(rows: WeekdayHourRow[], matches: (occupancy: number) => boolean): Window[] {
  const eligible = rows
    .filter((row) => row.available_minutes >= THRESHOLDS.slotMinMinutes)
    .map((row) => ({
      ...row,
      occupancy: row.booked_minutes / row.available_minutes,
    }))
    .filter((row) => matches(row.occupancy))
    .sort((a, b) => a.weekday - b.weekday || a.hour - b.hour);

  const result: Window[] = [];
  for (const row of eligible) {
    const last = result.at(-1);
    if (last && last.weekday === row.weekday && last.to === row.hour) {
      const minutes = last.minutes + row.available_minutes;
      last.occupancy = (last.occupancy * last.minutes + row.occupancy * row.available_minutes) / minutes;
      last.minutes = minutes;
      last.to = row.hour + 1;
    } else {
      result.push({
        weekday: row.weekday,
        from: row.hour,
        to: row.hour + 1,
        occupancy: row.occupancy,
        minutes: row.available_minutes,
      });
    }
  }
  return result;
}

const slotConfidence = (minutes: number): Confidence => (minutes >= 12 * 60 ? "alta" : minutes >= 6 * 60 ? "media" : "baja");

export function buildInsights(input: {
  weekdayHour: WeekdayHourRow[];
  overdue: OverdueRow[];
  weeks: number;
  /** El 20% de clientes que más gasta: si alguno se atrasa, merece un mensaje personal. */
  topClientIds?: ReadonlySet<string>;
}): Insight[] {
  const insights: Insight[] = [];

  // Incluye a "perdidos" (hasta un año): por un cliente top sí vale la pena insistir.
  const vipLate = input.overdue.filter(
    (row) => input.topClientIds?.has(row.client_id) && row.ratio >= THRESHOLDS.overdueRatio && row.days_since <= 365,
  );
  if (vipLate.length > 0) {
    insights.push({
      id: "vip-atrasado",
      tone: "alerta",
      title: `${vipLate.length === 1 ? "Uno de tus mejores clientes está atrasado" : `${vipLate.length} de tus mejores clientes están atrasados`}`,
      detail: `${vipLate
        .slice(0, 3)
        .map((row) => `${row.full_name.split(" ")[0]} (lleva ${row.days_since} días)`)
        .join(", ")}. Son los que más aportan: escríbeles personalmente.`,
      sampleSize: vipLate.length,
      sampleUnit: "clientes",
      confidence: overdueConfidence(vipLate),
    });
  }

  const overdue = overdueClients(input.overdue);
  if (overdue.length > 0) {
    const names = overdue.slice(0, 3).map((row) => row.full_name.split(" ")[0]);
    insights.push({
      id: "por-volver",
      tone: "oportunidad",
      title: `${overdue.length} cliente${overdue.length === 1 ? "" : "s"} pasaron su frecuencia habitual`,
      detail: `${names.join(", ")}${overdue.length > 3 ? " y otros" : ""} ya deberían haber vuelto según su ritmo. Escríbeles para agendar.`,
      sampleSize: overdue.length,
      sampleUnit: "clientes",
      confidence: overdueConfidence(overdue),
    });
  }

  const busy = windows(input.weekdayHour, (occupancy) => occupancy >= THRESHOLDS.busyOccupancy)
    .sort((a, b) => b.occupancy - a.occupancy)
    .slice(0, 2);
  for (const window of busy) {
    insights.push({
      id: `llena-${window.weekday}-${window.from}`,
      tone: "logro",
      title: `${WEEKDAYS[window.weekday]} ${hourRange(window.from, window.to)}: ${pct(window.occupancy)} ocupado`,
      detail: "Hay más demanda que horas. Podrías subir el precio en esa franja o abrir más horas cerca.",
      sampleSize: Math.round(window.minutes / 60),
      sampleUnit: "horas",
      confidence: slotConfidence(window.minutes),
    });
  }

  const quiet = windows(input.weekdayHour, (occupancy) => occupancy <= THRESHOLDS.quietOccupancy)
    .sort((a, b) => b.to - b.from - (a.to - a.from) || a.occupancy - b.occupancy)
    .slice(0, 2);
  for (const window of quiet) {
    insights.push({
      id: `floja-${window.weekday}-${window.from}`,
      tone: "oportunidad",
      title: `${WEEKDAYS[window.weekday]} ${hourRange(window.from, window.to)}: solo ${pct(window.occupancy)} ocupado`,
      detail: "Horas flojas: ideales para una promoción o para atender clientes nuevos.",
      sampleSize: Math.round(window.minutes / 60),
      sampleUnit: "horas",
      confidence: slotConfidence(window.minutes),
    });
  }

  const totals = input.weekdayHour.reduce(
    (sum, row) => ({
      appointments: sum.appointments + row.appointments + row.no_shows,
      noShows: sum.noShows + row.no_shows,
    }),
    { appointments: 0, noShows: 0 },
  );
  if (totals.appointments >= THRESHOLDS.noShowMinAppointments && totals.noShows > 0) {
    const overall = totals.noShows / totals.appointments;
    const byDay = new Map<number, { appointments: number; noShows: number }>();
    for (const row of input.weekdayHour) {
      const day = byDay.get(row.weekday) ?? { appointments: 0, noShows: 0 };
      byDay.set(row.weekday, {
        appointments: day.appointments + row.appointments + row.no_shows,
        noShows: day.noShows + row.no_shows,
      });
    }
    const worst = [...byDay.entries()]
      .map(([weekday, day]) => ({
        weekday,
        ...day,
        rate: day.appointments ? day.noShows / day.appointments : 0,
      }))
      .filter((day) => day.noShows >= THRESHOLDS.noShowMinCases && day.rate >= overall * THRESHOLDS.noShowFactor)
      .sort((a, b) => b.rate - a.rate)[0];
    if (worst) {
      insights.push({
        id: `inasistencias-${worst.weekday}`,
        tone: "alerta",
        title: `Los ${WEEKDAYS[worst.weekday].toLowerCase()} faltan más: ${pct(worst.rate)} vs ${pct(overall)} general`,
        detail: "Confirma esas citas por WhatsApp el día anterior.",
        sampleSize: worst.appointments,
        sampleUnit: "citas",
        confidence: worst.appointments >= 40 ? "alta" : worst.appointments >= 20 ? "media" : "baja",
      });
    }
  }

  if (input.weeks >= THRESHOLDS.bestDayMinWeeks) {
    const revenueByDay = new Map<number, number>();
    for (const row of input.weekdayHour) revenueByDay.set(row.weekday, (revenueByDay.get(row.weekday) ?? 0) + row.revenue);
    const total = [...revenueByDay.values()].reduce((sum, value) => sum + value, 0);
    const [bestDay, bestRevenue] = [...revenueByDay.entries()].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
    if (total > 0) {
      insights.push({
        id: "mejor-dia",
        tone: "logro",
        title: `Tu mejor día es el ${WEEKDAYS[bestDay].toLowerCase()}: ${pct(bestRevenue / total)} de tus ingresos`,
        detail: "Protege ese día: evita bloquearlo y asegura que tus mejores horas estén abiertas.",
        sampleSize: input.weeks,
        sampleUnit: "semanas",
        confidence: input.weeks >= 12 ? "alta" : "media",
      });
    }
  }

  return insights;
}
