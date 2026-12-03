"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { type ActionResult, serverError } from "@/lib/action-result";
import { freeSlotsFor } from "@/lib/agenda";
import { notifyBarberOfBooking } from "@/lib/email";
import { canCancel, clientIp, loadPublicAppointment, rateLimitError } from "@/lib/public-booking";
import { createAdminClient } from "@/lib/supabase/admin";
import { utcToZonedParts } from "@/lib/time";
import { publicRescheduleSchema } from "@/lib/validation/public-booking";

const NOT_CANCELLED: Record<string, string> = {
  ya_cancelada: "Esta hora ya estaba cancelada.",
  no_cancelable: "Esta hora ya no se puede cancelar.",
  fuera_de_plazo: "Ya pasó el plazo para cancelar online. Escríbele directo al negocio.",
  no_encontrada: "No encontramos esta hora.",
};

const NOT_MOVED: Record<string, string> = {
  no_modificable: "Esta hora ya no se puede cambiar.",
  fuera_de_plazo: "Ya pasó el plazo para cambiar la hora online. Escríbele directo al negocio.",
  misma_hora: "Elegiste la misma hora que ya tenías.",
  no_encontrada: "No encontramos esta hora.",
};

const SLOT_TAKEN = "Esa hora se acaba de ocupar. Elige otra, por favor.";

/** Oposición a promociones (art. 8): un clic, gratis y siempre disponible desde el link. */
export async function stopPromotionsAction(token: unknown): Promise<ActionResult> {
  const parsed = z.uuid().safeParse(token);
  if (!parsed.success) return { ok: false, error: "Link no válido." };

  const { error } = await createAdminClient().rpc("revoke_marketing_by_token", { p_token: parsed.data });
  if (error) return serverError("cita:promociones", error);

  // Sin revalidatePath: re-renderizar quitaría el botón junto con su mensaje de confirmación.
  return { ok: true, message: "Listo: ya no recibirás promociones." };
}

/** El token (UUID aleatorio) es la credencial: quien tiene el link puede cancelar. */
export async function cancelPublicAppointmentAction(token: unknown): Promise<ActionResult> {
  const parsed = z.uuid().safeParse(token);
  if (!parsed.success) return { ok: false, error: "Link no válido." };

  const { data, error } = await createAdminClient().rpc("cancel_public_appointment", { p_token: parsed.data });
  if (error) return serverError("cita:cancelar", error);

  revalidatePath(`/cita/${parsed.data}`);
  if (data === "cancelada") return { ok: true, message: "Tu hora quedó cancelada." };
  return { ok: false, error: NOT_CANCELLED[data] ?? "No se pudo cancelar." };
}

/**
 * Cambiar la hora con el link: mismo plazo que cancelar y mismas reglas que una
 * reserva nueva (la hora debe estar entre las libres). Sin Turnstile: el token ya
 * es la credencial y solo se obtiene reservando (con Turnstile).
 */
export async function reschedulePublicAction(input: unknown): Promise<ActionResult> {
  const parsed = publicRescheduleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Elige una hora." };
  const { token } = parsed.data;

  const appointment = await loadPublicAppointment(token);
  const barber = appointment?.barbers;
  if (!appointment || !barber) return { ok: false, error: NOT_MOVED.no_encontrada };
  if (!canCancel(appointment, barber.cancellation_notice_hours)) return { ok: false, error: NOT_MOVED.fuera_de_plazo };

  const limited = await rateLimitError(barber.id, await clientIp());
  if (limited) return limited;

  const admin = createAdminClient();
  const startsAt = new Date(parsed.data.startsAt);
  const slots = await freeSlotsFor(admin, {
    barber,
    date: utcToZonedParts(startsAt, barber.timezone).date,
    serviceId: appointment.service_id,
    publicBooking: true,
    excludeAppointmentId: appointment.id,
  });
  if (!slots.some((slot) => slot.start.getTime() === startsAt.getTime())) return { ok: false, error: SLOT_TAKEN };

  const { data, error } = await admin.rpc("reschedule_public_appointment", { p_token: token, p_starts_at: startsAt.toISOString() });
  if (error?.code === "23P01") return { ok: false, error: SLOT_TAKEN };
  if (error) return serverError("cita:cambiar", error);
  if (data !== "cambiada") return { ok: false, error: NOT_MOVED[data] ?? "No se pudo cambiar la hora." };

  after(() =>
    notifyBarberOfBooking({ kind: "cambio", barberId: barber.id, serviceId: appointment.service_id, startsAt, timeZone: barber.timezone }),
  );
  revalidatePath(`/cita/${token}`);
  redirect(`/cita/${token}?cambiada=1`);
}
