import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { computeFreeSlots, dayBoundsUtc, type Interval, type Slot } from "@/lib/availability";
import type { Database, Tables } from "@/lib/supabase/database.types";

type Db = SupabaseClient<Database>;

/** Estados que ocupan la agenda (los mismos que cubre la exclusion constraint). */
export const ACTIVE_STATUSES = ["pendiente", "confirmada", "completada"] as const;

const toInterval = (row: { starts_at: string; ends_at: string }): Interval => ({
  start: new Date(row.starts_at),
  end: new Date(row.ends_at),
});

/** Bloqueos y citas activas que se cruzan con `range`. */
export async function loadBusy(supabase: Db, range: Interval, excludeAppointmentId?: string): Promise<Interval[]> {
  const [blocks, appointments] = await Promise.all([
    supabase
      .from("time_blocks")
      .select("starts_at, ends_at")
      .lt("starts_at", range.end.toISOString())
      .gt("ends_at", range.start.toISOString()),
    supabase
      .from("appointments")
      .select("id, starts_at, ends_at")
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

type FreeSlotsOptions = {
  barber: Tables<"barbers">;
  date: string;
  serviceId: string;
  now?: Date;
  /** Al reagendar, la propia cita no cuenta como ocupada. */
  excludeAppointmentId?: string;
  /** Reserva pública: aplica anticipación mínima y máxima del barbero. */
  publicBooking?: boolean;
};

export async function freeSlotsFor(supabase: Db, options: FreeSlotsOptions): Promise<Slot[]> {
  const { barber, date } = options;
  const [service, hours, busy] = await Promise.all([
    supabase.from("services").select("duration_minutes").eq("id", options.serviceId).maybeSingle(),
    supabase.from("business_hours").select("weekday, opens, closes"),
    loadBusy(supabase, dayBoundsUtc(date, barber.timezone), options.excludeAppointmentId),
  ]);
  if (service.error) throw new Error(`services: ${service.error.message}`);
  if (hours.error) throw new Error(`business_hours: ${hours.error.message}`);
  if (!service.data) return [];

  return computeFreeSlots({
    date,
    timeZone: barber.timezone,
    hours: hours.data,
    busy,
    durationMinutes: service.data.duration_minutes,
    bufferMinutes: barber.buffer_minutes,
    stepMinutes: barber.slot_step_minutes,
    now: options.now ?? new Date(),
    minNoticeHours: options.publicBooking ? barber.min_notice_hours : 0,
    maxAdvanceDays: options.publicBooking ? barber.max_advance_days : undefined,
  });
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

/** Citas (todos los estados) que empiezan dentro del rango, con cliente y servicio. */
export async function loadAppointments(supabase: Db, range: Interval) {
  const { data, error } = await supabase
    .from("appointments")
    .select("id, starts_at, ends_at, status, price_charged, notes, source, clients(id, full_name, phone_e164), services(name, duration_minutes)")
    .gte("starts_at", range.start.toISOString())
    .lt("starts_at", range.end.toISOString())
    .order("starts_at");
  if (error) throw new Error(`appointments: ${error.message}`);
  return data;
}

export type AgendaAppointment = Awaited<ReturnType<typeof loadAppointments>>[number];
