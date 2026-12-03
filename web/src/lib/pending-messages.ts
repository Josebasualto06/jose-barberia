import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { dayBoundsUtc } from "@/lib/availability";
import { dueReminders, REVIEW_WINDOW_DAYS, reviewCandidates } from "@/lib/reminders";
import type { Database, Tables } from "@/lib/supabase/database.types";
import { addDaysToDate, utcToZonedParts } from "@/lib/time";

type Db = SupabaseClient<Database>;

const COLUMNS =
  "id, starts_at, created_at, status, public_token, clients(id, full_name, phone_e164, anonymized_at, blocked_at, marketing_consent), services(name), reminder_log(kind)";

type Barber = Pick<Tables<"barbers">, "timezone" | "remind_day_before" | "remind_same_day" | "review_url">;

/**
 * Mensajes que el barbero tiene por enviar hoy: recordatorios (mañana y próximas
 * horas) y pedidos de reseña. Con el cliente del panel (RLS: solo lo propio).
 */
export async function loadPendingMessages(supabase: Db, barber: Barber, now: Date) {
  const tomorrow = addDaysToDate(utcToZonedParts(now, barber.timezone).date, 1);
  const from = new Date(now.getTime() - REVIEW_WINDOW_DAYS * 24 * 3_600_000);

  const [appointments, asked] = await Promise.all([
    supabase
      .from("appointments")
      .select(COLUMNS)
      .in("status", ["pendiente", "confirmada", "completada"])
      .gte("starts_at", from.toISOString())
      .lt("starts_at", dayBoundsUtc(tomorrow, barber.timezone).end.toISOString())
      .order("starts_at"),
    barber.review_url
      ? supabase.from("reminder_log").select("appointments(client_id)").eq("kind", "review")
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (appointments.error) throw new Error(`appointments: ${appointments.error.message}`);
  if (asked.error) throw new Error(`reminder_log: ${asked.error.message}`);

  const askedClientIds = new Set(asked.data.flatMap((row) => (row.appointments ? [row.appointments.client_id] : [])));
  return {
    reminders: dueReminders(appointments.data, {
      now,
      timeZone: barber.timezone,
      dayBefore: barber.remind_day_before,
      sameDay: barber.remind_same_day,
    }),
    reviews: barber.review_url ? reviewCandidates(appointments.data, { now, askedClientIds }) : [],
  };
}

export type PendingMessages = Awaited<ReturnType<typeof loadPendingMessages>>;

/** Reservas web pendientes de confirmar desde ahora en adelante (aviso en la barra). */
export async function countPendingWebBookings(supabase: Db, now: Date): Promise<number> {
  const { count, error } = await supabase
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .eq("source", "public")
    .eq("status", "pendiente")
    .gte("starts_at", now.toISOString());
  if (error) throw new Error(`appointments: ${error.message}`);
  return count ?? 0;
}
