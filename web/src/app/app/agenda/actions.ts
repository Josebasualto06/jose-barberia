"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { type ActionResult, invalidInput, serverError } from "@/lib/action-result";
import { findBlockingTimeBlock, freeSlotsFor } from "@/lib/agenda";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { formatPhone } from "@/lib/phone";
import { sanitizeSearch, searchDigits } from "@/lib/search";
import { formatDateTime, zonedToUtc } from "@/lib/time";
import {
  appointmentDetailsSchema,
  appointmentSchema,
  appointmentStatusSchema,
  rescheduleSchema,
} from "@/lib/validation/appointment";

const MINUTE = 60_000;
const appointmentId = z.uuid();
const TAKEN = "Esa hora ya fue tomada. Elige otra.";

function revalidateAgenda() {
  revalidatePath("/app", "layout");
}

/** Rechaza horas que caen dentro de un bloqueo (vacaciones, trámite). */
async function blockedMessage(serviceId: string, startsAt: Date): Promise<string | null> {
  const { supabase } = await requireBarber();
  const barber = await getBarber();
  const service = await supabase.from("services").select("duration_minutes").eq("id", serviceId).maybeSingle();
  if (service.error || !service.data) return "El servicio no existe.";

  const end = new Date(startsAt.getTime() + (service.data.duration_minutes + barber.buffer_minutes) * MINUTE);
  const block = await findBlockingTimeBlock(supabase, { start: startsAt, end });
  if (!block) return null;
  const when = formatDateTime(block.starts_at, barber.timezone);
  return `Ese horario está bloqueado${block.reason ? ` (${block.reason})` : ""} desde ${when}.`;
}

export type SlotsResult = { ok: true; slots: { time: string; start: string }[] } | { ok: false; error: string };

export async function getFreeSlotsAction(date: unknown, serviceId: unknown, excludeId?: unknown): Promise<SlotsResult> {
  const { supabase } = await requireBarber();
  const parsed = z
    .object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), serviceId: z.uuid(), excludeId: z.uuid().optional() })
    .safeParse({ date, serviceId, excludeId: excludeId || undefined });
  if (!parsed.success) return { ok: false, error: "Elige servicio y fecha." };

  const slots = await freeSlotsFor(supabase, {
    barber: await getBarber(),
    date: parsed.data.date,
    serviceId: parsed.data.serviceId,
    excludeAppointmentId: parsed.data.excludeId,
  });
  return { ok: true, slots: slots.map((slot) => ({ time: slot.time, start: slot.start.toISOString() })) };
}

export type ClientOption = { id: string; fullName: string; phone: string };

export async function searchClientsAction(query: unknown): Promise<ClientOption[]> {
  const { supabase } = await requireBarber();
  const search = sanitizeSearch(typeof query === "string" ? query : "");
  if (search.length < 2) return [];

  const digits = searchDigits(search);
  const filters = [`full_name.ilike.*${search}*`];
  if (digits.length >= 3) filters.push(`phone_e164.ilike.*${digits}*`);
  const { data, error } = await supabase
    .from("clients")
    .select("id, full_name, phone_e164")
    .is("anonymized_at", null)
    .or(filters.join(","))
    .order("is_favorite", { ascending: false })
    .order("full_name")
    .limit(8);
  if (error) return [];
  return data.map((client) => ({ id: client.id, fullName: client.full_name, phone: formatPhone(client.phone_e164) }));
}

export async function createAppointmentAction(input: unknown): Promise<ActionResult> {
  const { supabase, barberId } = await requireBarber();
  const parsed = appointmentSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const appointment = parsed.data;
  const barber = await getBarber();

  let clientId: string;
  if (appointment.client.kind === "existing") {
    clientId = appointment.client.id;
  } else {
    const created = await supabase
      .from("clients")
      .insert({ barber_id: barberId, full_name: appointment.client.fullName, phone_e164: appointment.client.phone })
      .select("id")
      .single();
    if (created.error?.code === "23505") {
      // Ese teléfono ya es de un cliente: se agenda con su ficha en vez de duplicarlo.
      const existing = await supabase.from("clients").select("id").eq("phone_e164", appointment.client.phone).single();
      if (existing.error) return serverError("agenda:create:client", existing.error);
      clientId = existing.data.id;
    } else if (created.error) {
      return serverError("agenda:create:client", created.error);
    } else {
      clientId = created.data.id;
    }
  }

  const startsAt = zonedToUtc(appointment.date, appointment.time, barber.timezone);
  const blocked = await blockedMessage(appointment.serviceId, startsAt);
  if (blocked) return { ok: false, error: blocked, fieldErrors: { time: [blocked] } };

  const { error } = await supabase.from("appointments").insert({
    barber_id: barberId,
    client_id: clientId,
    service_id: appointment.serviceId,
    starts_at: startsAt.toISOString(),
    ends_at: startsAt.toISOString(), // lo recalcula el trigger: duración + descanso
    status: "confirmada",
    source: "manual",
    notes: appointment.notes || null,
    price_charged: appointment.price, // null = precio actual del servicio (trigger)
  });
  if (error?.code === "23P01") return { ok: false, error: TAKEN, fieldErrors: { time: [TAKEN] } };
  if (error) return serverError("agenda:create", error);

  revalidateAgenda();
  redirect(`/app/agenda?fecha=${appointment.date}`);
}

export async function rescheduleAppointmentAction(id: unknown, input: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsedId = appointmentId.safeParse(id);
  const parsed = rescheduleSchema.safeParse(input);
  if (!parsedId.success) return { ok: false, error: "Cita no válida." };
  if (!parsed.success) return invalidInput(parsed.error);
  const barber = await getBarber();

  const startsAt = zonedToUtc(parsed.data.date, parsed.data.time, barber.timezone);
  const blocked = await blockedMessage(parsed.data.serviceId, startsAt);
  if (blocked) return { ok: false, error: blocked, fieldErrors: { time: [blocked] } };

  const { data, error } = await supabase
    .from("appointments")
    .update({ starts_at: startsAt.toISOString(), service_id: parsed.data.serviceId })
    .eq("id", parsedId.data)
    .select("id");
  if (error?.code === "23P01") return { ok: false, error: TAKEN, fieldErrors: { time: [TAKEN] } };
  if (error) return serverError("agenda:reschedule", error);
  if (data.length === 0) return { ok: false, error: "La cita ya no existe." };

  revalidateAgenda();
  return { ok: true, message: `Cita movida a ${formatDateTime(startsAt, barber.timezone)}.` };
}

const STATUS_MESSAGES: Record<z.infer<typeof appointmentStatusSchema>, string> = {
  pendiente: "Cita marcada como pendiente.",
  confirmada: "Cita confirmada.",
  completada: "Cita completada.",
  cancelada: "Cita cancelada.",
  no_show: "Marcada como no asistió.",
};

export async function updateAppointmentStatusAction(id: unknown, status: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsedId = appointmentId.safeParse(id);
  const parsedStatus = appointmentStatusSchema.safeParse(status);
  if (!parsedId.success || !parsedStatus.success) return { ok: false, error: "Datos no válidos." };

  const { data, error } = await supabase
    .from("appointments")
    .update({ status: parsedStatus.data })
    .eq("id", parsedId.data)
    .select("id");
  // Reactivar una cita cancelada cuya hora ya tomó otra persona.
  if (error?.code === "23P01") return { ok: false, error: "No se puede reactivar: esa hora ya está ocupada por otra cita." };
  if (error) return serverError("agenda:status", error);
  if (data.length === 0) return { ok: false, error: "La cita ya no existe." };

  revalidateAgenda();
  return { ok: true, message: STATUS_MESSAGES[parsedStatus.data] };
}

export async function updateAppointmentDetailsAction(id: unknown, input: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsedId = appointmentId.safeParse(id);
  const parsed = appointmentDetailsSchema.safeParse(input);
  if (!parsedId.success) return { ok: false, error: "Cita no válida." };
  if (!parsed.success) return invalidInput(parsed.error);

  const { data, error } = await supabase
    .from("appointments")
    .update({
      notes: parsed.data.notes || null,
      ...(parsed.data.price !== null ? { price_charged: parsed.data.price } : {}),
    })
    .eq("id", parsedId.data)
    .select("id");
  if (error) return serverError("agenda:details", error);
  if (data.length === 0) return { ok: false, error: "La cita ya no existe." };

  revalidateAgenda();
  return { ok: true, message: "Cita actualizada." };
}

export async function deleteAppointmentAction(id: unknown, returnDate: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsedId = appointmentId.safeParse(id);
  if (!parsedId.success) return { ok: false, error: "Cita no válida." };

  const { data, error } = await supabase.from("appointments").delete().eq("id", parsedId.data).select("id");
  if (error) return serverError("agenda:delete", error);
  if (data.length === 0) return { ok: false, error: "La cita ya no existe." };

  revalidateAgenda();
  const date = typeof returnDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(returnDate) ? returnDate : "";
  redirect(date ? `/app/agenda?fecha=${date}` : "/app/agenda");
}
