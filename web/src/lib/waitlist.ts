import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { freeSlotsByDay, type SlotBarber } from "@/lib/agenda";
import { daysBetween } from "@/lib/periods";
import type { Database } from "@/lib/supabase/database.types";
import { utcToZonedParts } from "@/lib/time";

type Db = SupabaseClient<Database>;

const COLUMNS =
  "id, desired_date, note, notified_at, created_at, service_id, clients(id, full_name, phone_e164, anonymized_at, blocked_at, marketing_consent), services(name)";

/**
 * Anotaciones de hoy en adelante, cada una con las horas que hoy podría reservar
 * (mismas reglas que la página pública). Una consulta de horas por servicio, no por
 * anotación: la lista puede tener varias personas para el mismo día.
 */
export async function loadWaitlist(supabase: Db, barber: SlotBarber, now: Date) {
  const today = utcToZonedParts(now, barber.timezone).date;
  const { data, error } = await supabase
    .from("waitlist_entries")
    .select(COLUMNS)
    .gte("desired_date", today)
    .order("desired_date")
    .order("created_at");
  if (error) throw new Error(`waitlist_entries: ${error.message}`);

  const freeByService = new Map<string, Map<string, string[]>>();
  const serviceIds = [...new Set(data.map((entry) => entry.service_id))];
  await Promise.all(
    serviceIds.map(async (serviceId) => {
      const dates = data.filter((entry) => entry.service_id === serviceId).map((entry) => entry.desired_date);
      const from = dates.reduce((a, b) => (a < b ? a : b));
      const to = dates.reduce((a, b) => (a > b ? a : b));
      const byDay = await freeSlotsByDay(supabase, { barber, serviceId, from, days: daysBetween(from, to) + 1, publicBooking: true, now });
      freeByService.set(serviceId, new Map([...byDay].map(([day, slots]) => [day, slots.map((slot) => slot.time)])));
    }),
  );

  return data.map((entry) => ({ ...entry, freeTimes: freeByService.get(entry.service_id)?.get(entry.desired_date) ?? [] }));
}

export type WaitlistEntry = Awaited<ReturnType<typeof loadWaitlist>>[number];
