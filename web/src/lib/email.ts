import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { formatLocalDate, formatTime, utcToZonedParts } from "@/lib/time";
import { absoluteUrl } from "@/lib/whatsapp";

/** Correo saliente vía la API HTTP de Resend. Sin RESEND_API_KEY + EMAIL_FROM no se envía nada. */
export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendEmail({ to, subject, text }: { to: string; subject: string; text: string }): Promise<boolean> {
  if (!emailConfigured()) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text }),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) console.error(`[email] Resend respondió ${response.status}`);
    return response.ok;
  } catch (error) {
    console.error(`[email] sin respuesta: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

/**
 * Aviso al barbero de una reserva web nueva o de un cambio de hora hecho por el
 * cliente desde su link. A propósito SIN datos del cliente:
 * así el proveedor de correo no trata datos personales de los clientes (no hay que
 * sumarlo al aviso de privacidad) y el detalle se ve solo dentro de la app.
 */
export async function notifyBarberOfBooking(booking: {
  kind: "nueva" | "cambio";
  barberId: string;
  serviceId: string;
  startsAt: Date;
  timeZone: string;
}) {
  if (!emailConfigured()) return;
  const admin = createAdminClient();
  const [user, service] = await Promise.all([
    admin.auth.admin.getUserById(booking.barberId),
    admin.from("services").select("name").eq("id", booking.serviceId).eq("barber_id", booking.barberId).maybeSingle(),
  ]);
  const to = user.data.user?.email;
  if (!to) return;

  const day = formatLocalDate(utcToZonedParts(booking.startsAt, booking.timeZone).date);
  const time = formatTime(booking.startsAt, booking.timeZone);
  const link = absoluteUrl("/app");
  const what = service.data?.name ?? "un servicio";
  await sendEmail({
    to,
    subject: booking.kind === "nueva" ? `Nueva reserva web: ${day}, ${time}` : `Un cliente cambió su hora: ahora ${day}, ${time}`,
    text: [
      booking.kind === "nueva"
        ? `Tienes una reserva nueva desde tu link: ${what}, ${day} a las ${time}.`
        : `Un cliente cambió su hora desde su link. La nueva es: ${what}, ${day} a las ${time}.`,
      "Queda pendiente hasta que la confirmes.",
      link ? `Ábrela en la app: ${link}` : "Ábrela en la app para confirmarla.",
    ].join("\n\n"),
  });
}
