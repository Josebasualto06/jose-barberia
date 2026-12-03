/** Link wa.me con mensaje prellenado; el barbero lo envía desde su propio WhatsApp. */
export function whatsappLink(phoneE164: string, message: string): string {
  return `https://wa.me/${phoneE164.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}

type MessageData = { clientName: string; businessName: string; serviceName: string; when: string };

export function confirmationMessage({ clientName, businessName, serviceName, when }: MessageData): string {
  return `Hola ${clientName}! Tu hora en ${businessName} quedó confirmada: ${serviceName}, ${when}. ¡Te esperamos!`;
}

/** `appointmentUrl`: link de la cita, para que el cliente cancele o la agregue a su calendario. */
export function reminderMessage({ clientName, businessName, serviceName, when, appointmentUrl }: MessageData & { appointmentUrl?: string | null }): string {
  const base = `Hola ${clientName}! Te recordamos tu hora en ${businessName}: ${serviceName}, ${when}. ¿Nos confirmas?`;
  return appointmentUrl ? `${base} Si no puedes venir, avísanos o cancela aquí: ${appointmentUrl}` : base;
}

/**
 * Pedir reseña es un mensaje comercial: solo a quien aceptó promociones, y siempre
 * con la forma de dejar de recibirlos (el link de su cita tiene el botón).
 */
export function reviewMessage({
  clientName,
  businessName,
  reviewUrl,
  optOutUrl,
}: {
  clientName: string;
  businessName: string;
  reviewUrl: string;
  optOutUrl: string | null;
}): string {
  const base = `Hola ${clientName}! Gracias por venir a ${businessName}. Si te gustó la atención, ¿nos ayudas con una reseña? ${reviewUrl}`;
  return optOutUrl ? `${base}\n\nSi no quieres recibir más mensajes como este: ${optOutUrl}` : `${base}\n\nSi no quieres recibir más mensajes como este, respóndenos "NO".`;
}

/** Lista de espera: no es una reserva, así que se dice que la hora es de quien la tome primero. */
export function waitlistMessage({
  clientName,
  businessName,
  serviceName,
  day,
  times,
  bookingUrl,
}: {
  clientName: string;
  businessName: string;
  serviceName: string;
  day: string;
  times: string[];
  bookingUrl: string | null;
}): string {
  const shown = times.slice(0, 4).join(", ") + (times.length > 4 ? " y otras" : "");
  const base = `Hola ${clientName}! Se liberó una hora en ${businessName} para ${serviceName} el ${day}: ${shown}.`;
  return bookingUrl
    ? `${base} Si la quieres, resérvala aquí (es de quien la tome primero): ${bookingUrl}`
    : `${base} Si la quieres, respóndeme y te la reservo (es de quien la tome primero).`;
}

/** URL absoluta de la app (NEXT_PUBLIC_SITE_URL), o null si no está configurada. */
export function absoluteUrl(path: string): string | null {
  const base = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  return base ? `${base}${path}` : null;
}
