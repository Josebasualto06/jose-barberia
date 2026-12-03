import { addDaysToDate, utcToZonedParts } from "@/lib/time";

export type ReminderKind = "24h" | "2h" | "review";

const HOUR = 3_600_000;
/** El recordatorio "2 h antes" se ofrece desde 3 h antes hasta la hora de la cita. */
export const SAME_DAY_WINDOW_HOURS = 3;
/** La reseña se pide hasta 7 días después de la cita: más tarde el cliente ya no se acuerda. */
export const REVIEW_WINDOW_DAYS = 7;

type Client = {
  id: string;
  full_name: string;
  phone_e164: string | null;
  anonymized_at: string | null;
  blocked_at: string | null;
  marketing_consent: boolean;
};

export type MessageCandidate = {
  id: string;
  starts_at: string;
  created_at: string;
  status: string;
  public_token: string;
  clients: Client | null;
  services: { name: string } | null;
  reminder_log: { kind: string }[];
};

/** A quién se le puede escribir: con teléfono, no anonimizado y sin tratamiento bloqueado. */
export type ContactableClient = Client & { phone_e164: string };

export function isContactable(client: Client | null): client is ContactableClient {
  return Boolean(client?.phone_e164) && !client?.anonymized_at && !client?.blocked_at;
}

const time = (instant: string) => new Date(instant).getTime();

const alreadyLogged = (appointment: MessageCandidate, kind: ReminderKind) =>
  appointment.reminder_log.some((log) => log.kind === kind);

type ReminderOptions = { now: Date; timeZone: string; dayBefore: boolean; sameDay: boolean };

export type DueReminder<T extends MessageCandidate = MessageCandidate> = { kind: "24h" | "2h"; appointment: T; client: ContactableClient };
export type ReviewCandidate<T extends MessageCandidate = MessageCandidate> = { appointment: T; client: ContactableClient };

/**
 * Recordatorios pendientes, en orden de hora de la cita:
 *  - "24h": citas de mañana (día local del barbero) reservadas antes de hoy.
 *  - "2h": citas que empiezan dentro de las próximas 3 h, reservadas antes de ese día.
 * Quien reservó hace poco no necesita que se lo recuerden. Cada uno se ofrece una
 * sola vez (enviado u omitido queda en reminder_log).
 */
export function dueReminders<T extends MessageCandidate>(appointments: T[], options: ReminderOptions): DueReminder<T>[] {
  const { now, timeZone } = options;
  const today = utcToZonedParts(now, timeZone).date;
  const tomorrow = addDaysToDate(today, 1);
  const due: DueReminder<T>[] = [];

  for (const appointment of appointments) {
    if (appointment.status !== "pendiente" && appointment.status !== "confirmada") continue;
    const client = appointment.clients;
    if (!isContactable(client)) continue;
    const startsAt = new Date(appointment.starts_at).getTime();
    if (startsAt <= now.getTime()) continue;

    const day = utcToZonedParts(appointment.starts_at, timeZone).date;
    const bookedOn = utcToZonedParts(appointment.created_at, timeZone).date;

    if (options.sameDay && startsAt - now.getTime() <= SAME_DAY_WINDOW_HOURS * HOUR && bookedOn < day && !alreadyLogged(appointment, "2h")) {
      due.push({ kind: "2h", appointment, client });
    } else if (options.dayBefore && day === tomorrow && bookedOn < today && !alreadyLogged(appointment, "24h")) {
      due.push({ kind: "24h", appointment, client });
    }
  }
  return due.sort((a, b) => time(a.appointment.starts_at) - time(b.appointment.starts_at));
}

/**
 * A quién pedirle reseña: citas completadas en los últimos 7 días, solo clientes que
 * aceptaron promociones (decisión de José: es un mensaje comercial) y una sola vez
 * por cliente en toda la relación, aunque venga seguido. Si un cliente tiene varias
 * citas en la ventana, se usa la más reciente.
 */
export function reviewCandidates<T extends MessageCandidate>(
  appointments: T[],
  options: { now: Date; askedClientIds: ReadonlySet<string> },
): ReviewCandidate<T>[] {
  const since = options.now.getTime() - REVIEW_WINDOW_DAYS * 24 * HOUR;
  const byClient = new Map<string, ReviewCandidate<T>>();
  for (const appointment of appointments) {
    const client = appointment.clients;
    if (appointment.status !== "completada" || !isContactable(client) || !client.marketing_consent) continue;
    if (options.askedClientIds.has(client.id) || alreadyLogged(appointment, "review")) continue;
    const startsAt = new Date(appointment.starts_at).getTime();
    if (startsAt < since || startsAt > options.now.getTime()) continue;
    const current = byClient.get(client.id);
    if (!current || time(current.appointment.starts_at) < startsAt) byClient.set(client.id, { appointment, client });
  }
  return [...byClient.values()].sort((a, b) => time(b.appointment.starts_at) - time(a.appointment.starts_at));
}
