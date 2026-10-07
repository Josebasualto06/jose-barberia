import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { buildInsights, type Insight, type OverdueRow, overdueClients, type WeekdayHourRow } from "@/lib/insights";
import type { Database } from "@/lib/supabase/database.types";
import { addDaysToDate, utcToZonedParts, WEEKDAY_DISPLAY_ORDER, WEEKDAYS } from "@/lib/time";

type Db = SupabaseClient<Database>;

export const PERIODS = { 30: "30 días", 90: "3 meses", 365: "12 meses" } as const;
export type Period = keyof typeof PERIODS;
export const PERIOD_OPTIONS: readonly Period[] = [30, 90, 365];

export function parsePeriod(value: unknown): Period {
  const number = Number(value);
  return number === 90 || number === 365 ? number : 30;
}

type DailyRow = Database["public"]["Functions"]["stats_daily"]["Returns"][number];

export type Kpi = { value: number; previous: number | null };

/** Variación relativa; null si no hay base para comparar. */
export function delta(kpi: Kpi): number | null {
  if (kpi.previous === null || kpi.previous === 0) return null;
  return (kpi.value - kpi.previous) / kpi.previous;
}

function summarize(rows: DailyRow[]) {
  const sum = (key: "appointments" | "completed" | "no_shows" | "revenue") => rows.reduce((total, row) => total + Number(row[key]), 0);
  const completed = sum("completed");
  const revenue = sum("revenue");
  const noShows = sum("no_shows");
  const attended = sum("appointments") + noShows;
  return {
    revenue,
    completed,
    avgTicket: completed > 0 ? revenue / completed : 0,
    noShowRate: attended > 0 ? noShows / attended : 0,
    attended,
  };
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Agrupa ingresos diarios en días, semanas (desde el lunes) o meses según el período. */
function revenueSeries(rows: DailyRow[], period: Period) {
  const buckets = new Map<string, { label: string; value: number; from: string }>();
  for (const row of rows) {
    let key: string;
    let label: string;
    if (period === 30) {
      key = row.day;
      label = `${Number(row.day.slice(8, 10))}/${Number(row.day.slice(5, 7))}`;
    } else if (period === 90) {
      const weekday = new Date(`${row.day}T12:00:00Z`).getUTCDay();
      key = addDaysToDate(row.day, -((weekday + 6) % 7));
      label = `${Number(key.slice(8, 10))} ${MONTHS[Number(key.slice(5, 7)) - 1]}`;
    } else {
      key = row.day.slice(0, 7);
      label = `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(2, 4)}`;
    }
    const bucket = buckets.get(key) ?? { label, value: 0, from: row.day };
    bucket.value += Number(row.revenue);
    buckets.set(key, bucket);
  }
  return [...buckets.values()];
}

export async function loadStats(supabase: Db, timeZone: string, period: Period, now = new Date()) {
  const today = utcToZonedParts(now, timeZone).date;
  const from = addDaysToDate(today, -(period - 1));
  const previousFrom = addDaysToDate(from, -period);

  const [daily, weekdayHour, services, retention, overdue] = await Promise.all([
    supabase.rpc("stats_daily", { p_from: previousFrom, p_to: today }),
    supabase.rpc("stats_weekday_hour", { p_from: from, p_to: today }),
    supabase.rpc("stats_services", { p_from: from, p_to: today }),
    supabase.rpc("stats_retention"),
    supabase.rpc("stats_overdue_clients"),
  ]);
  for (const result of [daily, weekdayHour, services, retention, overdue]) {
    if (result.error) throw new Error(`No se pudieron calcular las estadísticas: ${result.error.message}`);
  }

  const dailyRows = daily.data ?? [];
  const current = dailyRows.filter((row) => row.day >= from);
  const previous = dailyRows.filter((row) => row.day < from);
  const currentSummary = summarize(current);
  const previousSummary = summarize(previous);
  const hasPrevious = previous.some((row) => Number(row.appointments) + Number(row.no_shows) + Number(row.cancelled) > 0);

  const weekdayHourRows: WeekdayHourRow[] = (weekdayHour.data ?? []).map((row) => ({
    weekday: row.weekday,
    hour: row.hour,
    days: row.days,
    appointments: row.appointments,
    completed: row.completed,
    no_shows: row.no_shows,
    revenue: Number(row.revenue),
    available_minutes: row.available_minutes,
    booked_minutes: row.booked_minutes,
  }));
  const available = weekdayHourRows.reduce((sum, row) => sum + row.available_minutes, 0);
  const booked = weekdayHourRows.reduce((sum, row) => sum + row.booked_minutes, 0);

  // Proyección del mes: solo desde el día 7 (antes es ruido).
  const monthStart = `${today.slice(0, 7)}-01`;
  const dayOfMonth = Number(today.slice(8, 10));
  const [year, month] = today.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthRevenue = dailyRows.filter((row) => row.day >= monthStart).reduce((sum, row) => sum + Number(row.revenue), 0);
  const projection = dayOfMonth >= 7 ? Math.round((monthRevenue / dayOfMonth) * daysInMonth) : null;

  const weekday = WEEKDAY_DISPLAY_ORDER.map((day) => {
    const rows = weekdayHourRows.filter((row) => row.weekday === day);
    return {
      weekday: day,
      label: WEEKDAYS[day].slice(0, 3),
      completed: rows.reduce((sum, row) => sum + row.completed, 0),
      revenue: rows.reduce((sum, row) => sum + row.revenue, 0),
    };
  });

  const overdueRows: OverdueRow[] = (overdue.data ?? []).map((row) => ({
    ...row,
    expected_interval_days: Number(row.expected_interval_days),
    ratio: Number(row.ratio),
  }));
  const weeksWithData = new Set(
    current.filter((row) => Number(row.completed) > 0).map((row) => addDaysToDate(row.day, -((new Date(`${row.day}T12:00:00Z`).getUTCDay() + 6) % 7))),
  ).size;

  const insights: Insight[] = buildInsights({ weekdayHour: weekdayHourRows, overdue: overdueRows, weeks: weeksWithData });

  return {
    today,
    from,
    kpis: {
      revenue: { value: currentSummary.revenue, previous: hasPrevious ? previousSummary.revenue : null },
      completed: { value: currentSummary.completed, previous: hasPrevious ? previousSummary.completed : null },
      avgTicket: { value: currentSummary.avgTicket, previous: hasPrevious && previousSummary.completed > 0 ? previousSummary.avgTicket : null },
      noShowRate: { value: currentSummary.noShowRate, previous: hasPrevious && previousSummary.attended > 0 ? previousSummary.noShowRate : null },
      occupancy: available > 0 ? booked / available : null,
    },
    month: { revenue: monthRevenue, projection, dayOfMonth },
    revenueSeries: revenueSeries(current, period),
    weekday,
    heatmap: weekdayHourRows,
    services: (services.data ?? []).map((row) => ({ name: row.name, completed: row.completed, revenue: Number(row.revenue) })),
    retention: retention.data ?? [],
    overdue: overdueClients(overdueRows),
    insights,
    sample: { completed: currentSummary.completed, weeks: weeksWithData },
  };
}

export type StatsData = Awaited<ReturnType<typeof loadStats>>;
