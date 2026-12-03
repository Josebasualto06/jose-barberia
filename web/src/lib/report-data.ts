import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { dayBoundsUtc } from "@/lib/availability";
import { comparisonRange, type ReportMonth } from "@/lib/reports";
import type { Database } from "@/lib/supabase/database.types";

type Db = SupabaseClient<Database>;

const PAGE_SIZE = 1000;

/** PostgREST devuelve a lo más 1000 filas: pide de a páginas (la consulta debe tener un orden estable). */
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

/** Citas del rango (o de todo el historial) y clientes activos con su resumen. Con el cliente del panel (RLS). */
export async function loadExcelReport(supabase: Db, timeZone: string, range: { from: string; to: string } | null) {
  const [appointments, clients, clientValues] = await Promise.all([
    fetchAll((from, to) => {
      let query = supabase
        .from("appointments")
        .select("starts_at, status, price_charged, source, clients(full_name), services(name)")
        .order("starts_at")
        .order("id");
      if (range) {
        query = query
          .gte("starts_at", dayBoundsUtc(range.from, timeZone).start.toISOString())
          .lt("starts_at", dayBoundsUtc(range.to, timeZone).end.toISOString());
      }
      return query.range(from, to);
    }),
    // Anonimizados y bloqueados quedan fuera de toda lista de clientes.
    fetchAll((from, to) =>
      supabase
        .from("clients")
        .select("id, full_name, phone_e164, marketing_consent")
        .is("anonymized_at", null)
        .is("blocked_at", null)
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) => supabase.rpc("stats_client_value").order("client_id").range(from, to)),
  ]);
  return { appointments, clients, clientValues };
}

/** Lo que necesita el PDF del mes: los mismos agregados SQL que Estadísticas. */
export async function loadMonthlyReport(supabase: Db, range: ReportMonth) {
  const previous = comparisonRange(range);
  const [daily, previousDaily, services, clients] = await Promise.all([
    supabase.rpc("stats_daily", { p_from: range.from, p_to: range.to }),
    supabase.rpc("stats_daily", { p_from: previous.from, p_to: previous.to }),
    supabase.rpc("stats_services", { p_from: range.from, p_to: range.to }),
    supabase.rpc("stats_clients_monthly", { p_from: range.from, p_to: range.to }),
  ]);
  for (const result of [daily, previousDaily, services, clients]) {
    if (result.error) throw new Error(`reporte mensual: ${result.error.message}`);
  }
  return {
    daily: daily.data ?? [],
    previousDaily: previousDaily.data ?? [],
    services: services.data ?? [],
    clients: clients.data?.[0] ?? null,
  };
}
