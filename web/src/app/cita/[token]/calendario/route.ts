import { displayName, loadPublicAppointment } from "@/lib/public-booking";

/** 20261012T130000Z (iCalendar en UTC: el teléfono lo muestra en su propia zona). */
const icsDate = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

// RFC 5545: escapar \ ; , y saltos de línea en los textos.
const icsText = (text: string) => text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

export async function GET(request: Request, { params }: RouteContext<"/cita/[token]/calendario">) {
  const { token } = await params;
  const appointment = await loadPublicAppointment(token);
  if (!appointment?.barbers || !appointment.services || appointment.status === "cancelada") {
    return new Response("Cita no encontrada", { status: 404 });
  }

  const start = new Date(appointment.starts_at);
  // Sin el descanso del barbero: al cliente le importa cuánto dura su servicio.
  const end = new Date(start.getTime() + appointment.services.duration_minutes * 60_000);
  const name = displayName(appointment.barbers);
  const link = new URL(`/cita/${token}`, request.url).toString();

  const body = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//JB Barberia//Reservas//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${token}@jb-barberia`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(`${appointment.services.name} en ${name}`)}`,
    ...(appointment.barbers.city ? [`LOCATION:${icsText(appointment.barbers.city)}`] : []),
    `DESCRIPTION:${icsText(`Ver o cancelar tu hora: ${link}`)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:-PT2H",
    `DESCRIPTION:${icsText(`Tu hora en ${name}`)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  return new Response(`${body}\r\n`, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="mi-hora.ics"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
    },
  });
}
