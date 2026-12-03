import type { Database } from "@/lib/supabase/database.types";
import { addDaysToDate } from "@/lib/time";

export type DailyRow = Database["public"]["Functions"]["stats_daily"]["Returns"][number];

/** KPIs de un rango a partir de stats_daily (los usan Estadísticas y el reporte mensual). */
export function summarize(rows: DailyRow[]) {
  const sum = (key: "appointments" | "completed" | "no_shows" | "cancelled" | "revenue" | "no_show_revenue") =>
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
    cancelled: sum("cancelled"),
    attended,
  };
}

/** Con menos clientes, "el 20%" son 1 o 2 personas y el porcentaje no significa nada. */
export const PARETO_MIN_CLIENTS = 10;

/** Qué parte de los ingresos viene del `share` (20%) de clientes que más gastan. */
export function pareto(revenues: number[], share = 0.2): { clients: number; topCount: number; topShare: number } | null {
  const positive = revenues.filter((value) => value > 0).sort((a, b) => b - a);
  if (positive.length < PARETO_MIN_CLIENTS) return null;
  const total = positive.reduce((sum, value) => sum + value, 0);
  const topCount = Math.max(1, Math.round(positive.length * share));
  const top = positive.slice(0, topCount).reduce((sum, value) => sum + value, 0);
  return { clients: positive.length, topCount, topShare: top / total };
}

const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** Días con horario de atención entre `from` y `to` (inclusive). */
export function openDaysBetween(from: string, to: string, openWeekdays: ReadonlySet<number>): number {
  let count = 0;
  for (let day = from; day <= to; day = addDaysToDate(day, 1)) if (openWeekdays.has(weekdayOf(day))) count++;
  return count;
}

export type GoalStatus = "lograda" | "cubierta" | "a-buen-ritmo" | "bajo-el-ritmo" | "sin-dias";

export type GoalProgress = {
  goal: number;
  realized: number;
  booked: number;
  /** Fracción de la meta ya ganada (puede pasar de 1). */
  progress: number;
  /** Falta para la meta después de contar lo ya agendado. */
  gapAfterBooked: number;
  remainingOpenDays: number;
  /** Lo que habría que ganar por cada día de atención que queda (además de lo agendado). */
  neededPerOpenDay: number;
  /** Promedio real por día de atención transcurrido en el mes. */
  averagePerOpenDay: number | null;
  status: GoalStatus;
};

/**
 * Avance de la meta mensual. `realized` = completadas hasta hoy; `booked` = pendientes y
 * confirmadas del resto del mes. Lo accionable no es el % sino cuánto falta por día de
 * atención comparado con el promedio real que lleva el barbero.
 */
export function goalProgress(input: {
  goal: number;
  realized: number;
  booked: number;
  today: string;
  openWeekdays: ReadonlySet<number>;
}): GoalProgress {
  const { goal, realized, booked, today, openWeekdays } = input;
  const monthStart = `${today.slice(0, 7)}-01`;
  const [year, month] = today.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

  const elapsedOpenDays = openDaysBetween(monthStart, today, openWeekdays);
  const remainingOpenDays = openDaysBetween(addDaysToDate(today, 1), monthEnd, openWeekdays);
  const gapAfterBooked = Math.max(0, goal - realized - booked);
  const neededPerOpenDay = remainingOpenDays > 0 ? gapAfterBooked / remainingOpenDays : 0;
  const averagePerOpenDay = elapsedOpenDays > 0 ? realized / elapsedOpenDays : null;

  let status: GoalStatus;
  if (realized >= goal) status = "lograda";
  else if (gapAfterBooked === 0) status = "cubierta";
  else if (remainingOpenDays === 0) status = "sin-dias";
  else if (averagePerOpenDay !== null && neededPerOpenDay <= averagePerOpenDay) status = "a-buen-ritmo";
  else status = "bajo-el-ritmo";

  return {
    goal,
    realized,
    booked,
    progress: goal > 0 ? realized / goal : 0,
    gapAfterBooked,
    remainingOpenDays,
    neededPerOpenDay,
    averagePerOpenDay,
    status,
  };
}
