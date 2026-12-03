import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { dayBoundsUtc } from "@/lib/availability";
import { type ForecastDay, ML_MODELS, type MlModel, parseRunMetrics, type RunMetrics, summarizeForecast } from "@/lib/ml-forecast";
import type { Database, Tables } from "@/lib/supabase/database.types";
import { utcToZonedParts } from "@/lib/time";

type Db = SupabaseClient<Database>;
type Barber = Pick<Tables<"barbers">, "ml_enabled" | "timezone">;

export type MlRun = RunMetrics & { id: string; model: MlModel; trainedAt: string; promoted: boolean };
export type MlOverview =
  | { enabled: false }
  | { enabled: true; runs: Partial<Record<MlModel, MlRun>>; forecast: ForecastDay[] };

/** Estado del interruptor, última corrida por modelo y, si la demanda está promovida, su pronóstico. Con RLS. */
export async function loadMlOverview(supabase: Db, barber: Barber, now: Date): Promise<MlOverview> {
  if (!barber.ml_enabled) return { enabled: false };

  const { data, error } = await supabase
    .from("ml_runs")
    .select("id, model_name, trained_at, promoted, metrics")
    .in("model_name", [...ML_MODELS])
    .order("trained_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(`ml_runs: ${error.message}`);

  const runs: Partial<Record<MlModel, MlRun>> = {};
  for (const run of data) {
    const model = run.model_name as MlModel;
    runs[model] ??= { id: run.id, model, trainedAt: run.trained_at, promoted: run.promoted, ...parseRunMetrics(model, run.metrics) };
  }

  const demand = runs.demand;
  if (!demand?.promoted) return { enabled: true, runs, forecast: [] };

  const today = utcToZonedParts(now, barber.timezone).date;
  const rows = await supabase
    .from("ml_demand_forecast")
    .select("date, hour, predicted_bookings")
    .eq("run_id", demand.id)
    .gte("date", today)
    .order("date")
    .order("hour");
  if (rows.error) throw new Error(`ml_demand_forecast: ${rows.error.message}`);
  if (rows.data.length === 0) return { enabled: true, runs, forecast: [] };

  const lastDate = rows.data[rows.data.length - 1]!.date;
  const booked = await supabase
    .from("appointments")
    .select("starts_at")
    .neq("status", "cancelada")
    .gte("starts_at", dayBoundsUtc(today, barber.timezone).start.toISOString())
    .lt("starts_at", dayBoundsUtc(lastDate, barber.timezone).end.toISOString());
  if (booked.error) throw new Error(`appointments: ${booked.error.message}`);

  const bookedByDate: Record<string, number> = {};
  for (const { starts_at } of booked.data) {
    const date = utcToZonedParts(starts_at, barber.timezone).date;
    bookedByDate[date] = (bookedByDate[date] ?? 0) + 1;
  }
  return { enabled: true, runs, forecast: summarizeForecast(rows.data, bookedByDate) };
}

/** Probabilidad de inasistencia de una cita según el modelo promovido (null si no hay). Con RLS. */
export async function loadNoShowScore(supabase: Db, appointmentId: string) {
  const { data, error } = await supabase
    .from("ml_noshow_scores")
    .select("probability, ml_runs!inner(promoted, metrics)")
    .eq("appointment_id", appointmentId)
    .eq("ml_runs.promoted", true)
    .maybeSingle();
  if (error) throw new Error(`ml_noshow_scores: ${error.message}`);
  if (!data) return null;
  return { probability: data.probability, baseRate: parseRunMetrics("noshow", data.ml_runs.metrics).baseRate };
}
