import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { computeFreeSlots, dayBoundsUtc, type Interval, type Slot } from "@/lib/availability";
import type { Database, Tables } from "@/lib/supabase/database.types";
import { addDaysToDate } from "@/lib/time";

type Db = SupabaseClient<Database>;

/** Estados que ocupan la agenda (los mismos que cubre la exclusion constraint). */
export const ACTIVE_STATUSES = ["pendiente", "confirmada", "completada"] as const;

const toInterval = (row: { starts_at: string; ends_at: string }): Interval => ({
  start: new Date(row.starts_at),
  end: new Date(row.ends_at),
});

// Todas las consultas filtran por barber_id aunque RLS ya lo haga en el panel: la
// reserva pública usa service_role (sin RLS) y sin el filtro mezclaría barberos.

/** Bloqueos y citas activas del barbero que se cruzan con `range`. */
async function loadBusy(supabase: Db, barberId: string, range: Interval, excludeAppointmentId?: string): Promise<Interval[]> {
  const [blocks, appointments] = await Promise.all([
    supabase
      .from("time_blocks")
      .select("starts_at, ends_at")
      .eq("barber_id", barberId)
      .lt("starts_at", range.end.toISOString())
      .gt("ends_at", range.start.toISOString()),
    supabase
      .from("appointments")
      .select("id, starts_at, ends_at")
      .eq("barber_id", barberId)
      .in("status", [...ACTIVE_STATUSES])
      .lt("starts_at", range.end.toISOString())
      .gt("ends_at", range.start.toISOString()),
  ]);
  if (blocks.error) throw new Error(`time_blocks: ${blocks.error.message}`);
  if (appointments.error) throw new Error(`appointments: ${appointments.error.message}`);

  return [
    ...blocks.data.map(toInterval),
    ...appointments.data.filter((row) => row.id !== excludeAppointmentId).map(toInterval),
  ];
}

export type SlotBarber = Pick<
  Tables<"barbers">,
  "id" | "timezone" | "buffer_minutes" | "slot_step_minutes" | "min_notice_hours" | "max_advance_days"
>;

type FreeSlotsOptions = {
  barber: SlotBarber;
  serviceId: string;
  now?: Date;
  /** Al reagendar, la propia cita no cuenta como ocupada. */
  excludeAppointmentId?: string;
  /** Reserva pública: aplica anticipación mínima y máxima del barbero y exige servicio activo. */
  publicBooking?: boolean;
};

/** Horas libres de `days` días seguidos desde `from`, con una sola consulta por tabla. */
export async function freeSlotsByDay(
  supabase: Db,
  options: FreeSlotsOptions & { from: string; days: number },
): Promise<Map<string, Slot[]>> {
  const { barber, from, days } = options;
  const dates = Array.from({ length: days }, (_, index) => addDaysToDate(from, index));
  const range = { start: dayBoundsUtc(from, barber.timezone).start, end: dayBoundsUtc(dates[dates.length - 1], barber.timezone).end };

  let serviceQuery = supabase.from("services").select("duration_minutes").eq("barber_id", barber.id).eq("id", options.serviceId);
  if (options.publicBooking) serviceQuery = serviceQuery.eq("active", true);
  const [service, hours, busy] = await Promise.all([
    serviceQuery.maybeSingle(),
    supabase.from("business_hours").select("weekday, opens, closes").eq("barber_id", barber.id),
    loadBusy(supabase, barber.id, range, options.excludeAppointmentId),
  ]);
  if (service.error) throw new Error(`services: ${service.error.message}`);
  if (hours.error) throw new Error(`business_hours: ${hours.error.message}`);

  const result = new Map<string, Slot[]>();
  if (!service.data) return result;
  const now = options.now ?? new Date();
  for (const date of dates) {
    result.set(
      date,
      computeFreeSlots({
        date,
        timeZone: barber.timezone,
        hours: hours.data,
        busy,
        durationMinutes: service.data.duration_minutes,
        bufferMinutes: barber.buffer_minutes,
        stepMinutes: barber.slot_step_minutes,
        now,
        minNoticeHours: options.publicBooking ? barber.min_notice_hours : 0,
        maxAdvanceDays: options.publicBooking ? barber.max_advance_days : undefined,
      }),
    );
  }
  return result;
}

export async function freeSlotsFor(supabase: Db, options: FreeSlotsOptions & { date: string }): Promise<Slot[]> {
  const byDay = await freeSlotsByDay(supabase, { ...options, from: options.date, days: 1 });
  return byDay.get(options.date) ?? [];
}

/** Primer bloqueo (vacaciones, trámite) que se cruza con el intervalo, si lo hay. */
export async function findBlockingTimeBlock(supabase: Db, interval: Interval) {
  const { data, error } = await supabase
    .from("time_blocks")
    .select("reason, starts_at, ends_at")
    .lt("starts_at", interval.end.toISOString())
    .gt("ends_at", interval.start.toISOString())
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`time_blocks: ${error.message}`);
  return data;
}

/** Citas activas dentro de un rango (para avisar al crear un bloqueo). */
export async function activeAppointmentsIn(supabase: Db, interval: Interval) {
  const { data, error } = await supabase
    .from("appointments")
    .select("id, starts_at, clients(full_name)")
    .in("status", ["pendiente", "confirmada"])
    .lt("starts_at", interval.end.toISOString())
    .gt("ends_at", interval.start.toISOString())
    .order("starts_at");
  if (error) throw new Error(`appointments: ${error.message}`);
  return data;
}

const APPOINTMENT_COLUMNS =
  "id, starts_at, ends_at, status, price_charged, notes, source, clients(id, full_name, phone_e164), services(name, duration_minutes)";

/** Citas (todos los estados) que empiezan dentro del rango, con cliente y servicio. */
export async function loadAppointments(supabase: Db, range: Interval) {
  const { data, error } = await supabase
    .from("appointments")
    .select(APPOINTMENT_COLUMNS)
    .gte("starts_at", range.start.toISOString())
    .lt("starts_at", range.end.toISOString())
    .order("starts_at");
  if (error) throw new Error(`appointments: ${error.message}`);
  return data;
}

/**
 * Citas futuras que el barbero aún no confirma. Desde el panel se agenda como
 * confirmada: una pendiente es una reserva web o un cambio de hora del cliente.
 */
export async function loadPendingWebBookings(supabase: Db, now: Date) {
  const { data, error } = await supabase
    .from("appointments")
    .select(APPOINTMENT_COLUMNS)
    .eq("status", "pendiente")
    .gte("starts_at", now.toISOString())
    .order("starts_at")
    .limit(20);
  if (error) throw new Error(`appointments: ${error.message}`);
  return data;
}

export type AgendaAppointment = Awaited<ReturnType<typeof loadAppointments>>[number];
