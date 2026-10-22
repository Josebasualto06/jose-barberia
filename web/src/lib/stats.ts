import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { goalProgress, pareto } from "@/lib/business-metrics";
import { buildInsights, type Insight, lostClients, type OverdueRow, overdueClients, type WeekdayHourRow } from "@/lib/insights";
import { daysBetween, type Period, periodStart } from "@/lib/periods";
import type { Database } from "@/lib/supabase/database.types";
import { addDaysToDate, utcToZonedParts, WEEKDAY_DISPLAY_ORDER, WEEKDAYS } from "@/lib/time";

type Db = SupabaseClient<Database>;

type DailyRow = Database["public"]["Functions"]["stats_daily"]["Returns"][number];

function summarize(rows: DailyRow[]) {
  const sum = (key: "appointments" | "completed" | "no_shows" | "revenue" | "no_show_revenue") =>
    rows.reduce((total, row) => total + Number(row[key]), 0);
  const completed = sum("completed");
  const revenue = sum("revenue");
  const noShows = sum("no_shows");
  const attended = sum("appointments") + noShows;
  return {
    revenue,
    completed,
    avgTicket: completed > 0 ? revenue / completed : 0,
    noShowRate: attended > 0 ? noShows / attended : 0,
    noShows,
    noShowRevenue: sum("no_show_revenue"),
    attended,
  };
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Agrupa ingresos diarios en días, semanas (desde el lunes) o meses según el período. */
function revenueSeries(rows: DailyRow[], period: Period) {
  const buckets = new Map<string, { label: string; value: number; from: string; partial: boolean }>();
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
    const bucket = buckets.get(key) ?? { label, value: 0, from: row.day, partial: false };
    bucket.value += Number(row.revenue);
    buckets.set(key, bucket);
  }
  const series = [...buckets.values()];
  // La última barra incluye hoy: está en curso y no se compara de igual a igual.
  const last = series.at(-1);
  if (last) last.partial = true;
  return series;
}

type BarberSettings = { timezone: string; monthly_revenue_goal: number | null };

export async function loadStats(supabase: Db, barber: BarberSettings, period: Period, now = new Date()) {
  const timeZone = barber.timezone;
  const today = utcToZonedParts(now, timeZone).date;
  const from = periodStart(today, period);
  const previousFrom = addDaysToDate(from, -(daysBetween(from, today) + 1));
  const monthStart = `${today.slice(0, 7)}-01`;
  const [year, month] = today.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthEnd = `${today.slice(0, 7)}-${String(daysInMonth).padStart(2, "0")}`;
  // Nuevos vs recurrentes: al menos los últimos 6 meses completos (o el período si es más largo).
  const monthlyFrom = period === 365 ? from : new Date(Date.UTC(year, month - 1 - 5, 1)).toISOString().slice(0, 10);

  const [daily, weekdayHour, services, retention, overdue, monthDaily, clientValue, monthlyClients, rhythm, hours] = await Promise.all([
    supabase.rpc("stats_daily", { p_from: previousFrom, p_to: today }),
    supabase.rpc("stats_weekday_hour", { p_from: from, p_to: today }),
    supabase.rpc("stats_services", { p_from: from, p_to: today }),
    supabase.rpc("stats_retention"),
    supabase.rpc("stats_overdue_clients"),
    supabase.rpc("stats_daily", { p_from: monthStart, p_to: monthEnd }),
    supabase.rpc("stats_client_value"),
    supabase.rpc("stats_clients_monthly", { p_from: monthlyFrom, p_to: today }),
    supabase.rpc("stats_visit_rhythm"),
    supabase.from("business_hours").select("weekday"),
  ]);
  for (const result of [daily, weekdayHour, services, retention, overdue, monthDaily, clientValue, monthlyClients, rhythm, hours]) {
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
  const availableMinutes = weekdayHourRows.reduce((sum, row) => sum + row.available_minutes, 0);
  const bookedMinutes = weekdayHourRows.reduce((sum, row) => sum + row.booked_minutes, 0);

  // Mes en curso: lo ganado hasta hoy y lo agendado desde hoy (las pendientes de días pasados no cuentan).
  const monthRows = monthDaily.data ?? [];
  const monthRevenue = monthRows.filter((row) => row.day <= today).reduce((sum, row) => sum + Number(row.revenue), 0);
  const monthBooked = monthRows.filter((row) => row.day >= today).reduce((sum, row) => sum + Number(row.expected_revenue), 0);
  const dayOfMonth = Number(today.slice(8, 10));
  // Redondeada a $10.000: con una semana de datos, mostrar cada peso sería precisión falsa.
  const projection = dayOfMonth >= 7 ? Math.round(((monthRevenue / dayOfMonth) * daysInMonth) / 10_000) * 10_000 : null;
  const openWeekdays = new Set((hours.data ?? []).map((row) => row.weekday));
  const goal =
    barber.monthly_revenue_goal && barber.monthly_revenue_goal > 0
      ? goalProgress({ goal: barber.monthly_revenue_goal, realized: monthRevenue, booked: monthBooked, today, openWeekdays })
      : null;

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
  const overdueById = new Map(overdueRows.map((row) => [row.client_id, row]));

  // Mejores clientes: todo el historial (el valor de un cliente se construye en años).
  const valueRows = (clientValue.data ?? []).map((row) => ({
    clientId: row.client_id,
    fullName: row.full_name,
    phone: row.phone_e164,
    revenue: Number(row.revenue),
    visits: row.visits,
    lastVisit: row.last_visit,
    medianInterval: row.median_interval_days === null ? null : Number(row.median_interval_days),
  }));
  const paretoResult = pareto(valueRows.map((row) => row.revenue));
  const topClientIds = new Set(valueRows.slice(0, paretoResult?.topCount ?? 0).map((row) => row.clientId));
  // Los anonimizados (sin teléfono) cuentan para la regla 80/20, pero no se listan: ya no son un contacto.
  const topClients = valueRows.filter((row) => row.phone !== null).slice(0, 10).map((row) => {
    const late = overdueById.get(row.clientId);
    return { ...row, daysSince: late?.days_since ?? null, late: Boolean(late && late.ratio >= 1.5) };
  });

  const weeksWithData = new Set(
    current.filter((row) => Number(row.completed) > 0).map((row) => addDaysToDate(row.day, -((new Date(`${row.day}T12:00:00Z`).getUTCDay() + 6) % 7))),
  ).size;
  const insights: Insight[] = buildInsights({ weekdayHour: weekdayHourRows, overdue: overdueRows, weeks: weeksWithData, topClientIds });

  const rhythmRow = rhythm.data?.[0];
  return {
    today,
    from,
    kpis: {
      revenue: { value: currentSummary.revenue, previous: hasPrevious ? previousSummary.revenue : null },
      completed: { value: currentSummary.completed, previous: hasPrevious ? previousSummary.completed : null },
      avgTicket: { value: currentSummary.avgTicket, previous: hasPrevious && previousSummary.completed > 0 ? previousSummary.avgTicket : null },
      noShowRate: { value: currentSummary.noShowRate, previous: hasPrevious && previousSummary.attended > 0 ? previousSummary.noShowRate : null },
      occupancy: availableMinutes > 0 ? bookedMinutes / availableMinutes : null,
      /** Ingreso por hora de atención (horario menos bloqueos), no por hora ocupada. */
      revenuePerOpenHour: availableMinutes > 0 ? currentSummary.revenue / (availableMinutes / 60) : null,
      lostToNoShows: { amount: currentSummary.noShowRevenue, count: currentSummary.noShows },
    },
    month: { revenue: monthRevenue, booked: monthBooked, projection, dayOfMonth, goal },
    revenueSeries: revenueSeries(current, period),
    weekday,
    heatmap: weekdayHourRows,
    services: (services.data ?? []).map((row) => ({ name: row.name, completed: row.completed, revenue: Number(row.revenue) })),
    retention: retention.data ?? [],
    overdue: overdueClients(overdueRows),
    lostCount: lostClients(overdueRows).length,
    pareto: paretoResult,
    topClients,
    clientsMonthly: (monthlyClients.data ?? []).map((row) => ({
      month: row.month,
      newClients: row.new_clients,
      returning: row.returning_clients,
      partial: row.month.slice(0, 7) === today.slice(0, 7),
    })),
    rhythm: rhythmRow && rhythmRow.clients > 0 ? { clients: rhythmRow.clients, median: Number(rhythmRow.median_days), p25: Number(rhythmRow.p25_days), p75: Number(rhythmRow.p75_days) } : null,
    insights,
    sample: { completed: currentSummary.completed, weeks: weeksWithData },
  };
}

export type StatsData = Awaited<ReturnType<typeof loadStats>>;
