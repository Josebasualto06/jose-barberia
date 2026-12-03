"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";

import { type ActionResult, invalidInput, serverError } from "@/lib/action-result";
import { freeSlotsFor } from "@/lib/agenda";
import { notifyBarberOfBooking } from "@/lib/email";
import { BOOKING_RATE_LIMIT, clientIp, hashIp, loadPublicBarber, verifyTurnstile } from "@/lib/public-booking";
import { createAdminClient } from "@/lib/supabase/admin";
import { utcToZonedParts } from "@/lib/time";
import { publicBookingSchema } from "@/lib/validation/public-booking";

const SLOT_TAKEN = "Esa hora se acaba de ocupar. Elige otra, por favor.";

/** Endpoint público: cualquiera puede llamarlo, así que todo se revalida aquí. */
export async function bookPublicAction(input: unknown): Promise<ActionResult> {
  const parsed = publicBookingSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const booking = parsed.data;

  const barber = await loadPublicBarber(booking.slug);
  if (!barber) return { ok: false, error: "Esta página de reservas ya no existe." };

  const ip = await clientIp();
  if (!(await verifyTurnstile(booking.turnstileToken, ip))) {
    return { ok: false, error: "No pudimos verificar que no eres un robot. Intenta de nuevo." };
  }

  const admin = createAdminClient();
  const attempt = await admin.rpc("register_booking_attempt", {
    p_barber_id: barber.id,
    p_ip_hash: hashIp(ip),
    p_window_minutes: BOOKING_RATE_LIMIT.windowMinutes,
    p_max_attempts: BOOKING_RATE_LIMIT.maxAttempts,
  });
  if (attempt.error) return serverError("reservar:limite", attempt.error);
  if (!attempt.data) return { ok: false, error: "Demasiados intentos seguidos. Espera un rato o escríbele directo al negocio." };

  // La BD solo impide choques entre citas; horario, bloqueos y anticipación los
  // garantiza que la hora sea exactamente una de las que ofrece la agenda.
  const startsAt = new Date(booking.startsAt);
  const slots = await freeSlotsFor(admin, {
    barber,
    date: utcToZonedParts(startsAt, barber.timezone).date,
    serviceId: booking.serviceId,
    publicBooking: true,
  });
  if (!slots.some((slot) => slot.start.getTime() === startsAt.getTime())) return { ok: false, error: SLOT_TAKEN };

  const { data: token, error } = await admin.rpc("book_public_appointment", {
    p_barber_id: barber.id,
    p_service_id: booking.serviceId,
    p_starts_at: startsAt.toISOString(),
    p_full_name: booking.fullName,
    p_phone_e164: booking.phone,
    p_marketing_consent: booking.marketing,
  });
  if (error) {
    if (error.code === "23P01") return { ok: false, error: SLOT_TAKEN };
    if (error.code === "23503") return { ok: false, error: "Ese servicio ya no está disponible." };
    return serverError("reservar", error);
  }

  // Después de responder: el cliente no espera al correo, y si este falla la reserva ya quedó.
  after(() => notifyBarberOfBooking({ barberId: barber.id, serviceId: booking.serviceId, startsAt, timeZone: barber.timezone }));
  redirect(`/cita/${token}?nueva=1`);
}
