"use server";

import { type ActionResult, invalidInput, serverError } from "@/lib/action-result";
import { clientIp, loadPublicBarber, rateLimitError, verifyTurnstile } from "@/lib/public-booking";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatLocalDate } from "@/lib/time";
import { publicWaitlistSchema } from "@/lib/validation/public-booking";

/** Endpoint público: mismas defensas que reservar (Turnstile + límite por IP). */
export async function joinWaitlistAction(input: unknown): Promise<ActionResult> {
  const parsed = publicWaitlistSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const entry = parsed.data;

  const barber = await loadPublicBarber(entry.slug);
  if (!barber) return { ok: false, error: "Esta página de reservas ya no existe." };

  const ip = await clientIp();
  if (!(await verifyTurnstile(entry.turnstileToken, ip))) {
    return { ok: false, error: "No pudimos verificar que no eres un robot. Intenta de nuevo." };
  }
  const limited = await rateLimitError(barber.id, ip);
  if (limited) return limited;

  const { data: added, error } = await createAdminClient().rpc("join_public_waitlist", {
    p_barber_id: barber.id,
    p_service_id: entry.serviceId,
    p_desired_date: entry.desiredDate,
    p_full_name: entry.fullName,
    p_phone_e164: entry.phone,
    p_note: entry.note,
  });
  if (error?.code === "22023") {
    return { ok: false, error: "Elige un día dentro de las fechas en que se puede reservar.", fieldErrors: { desiredDate: ["Fuera de las fechas reservables."] } };
  }
  if (error?.code === "23503") return { ok: false, error: "Ese servicio ya no está disponible." };
  if (error) return serverError("lista-espera", error);

  const day = formatLocalDate(entry.desiredDate);
  return {
    ok: true,
    message: added
      ? `Listo, quedaste en la lista de espera para el ${day}. Si se libera una hora te escribirán por WhatsApp.`
      : `Ya estabas en la lista de espera para el ${day}.`,
  };
}
