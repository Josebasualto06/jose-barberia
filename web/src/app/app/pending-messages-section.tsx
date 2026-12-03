import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PendingMessages } from "@/lib/pending-messages";
import { isContactable } from "@/lib/reminders";
import { formatLocalDate, formatTime, utcToZonedParts } from "@/lib/time";
import type { WaitlistEntry } from "@/lib/waitlist";
import { absoluteUrl, reminderMessage, reviewMessage, waitlistMessage, whatsappLink } from "@/lib/whatsapp";

import { markWaitlistNotifiedAction, undoWaitlistNotifiedAction } from "./espera/actions";
import { logMessageAction, undoMessageAction } from "./message-actions";
import { MessageItem } from "./message-item";

type Props = {
  messages: PendingMessages;
  waitlist: WaitlistEntry[];
  timeZone: string;
  businessName: string;
  slug: string;
  reviewUrl: string | null;
};

const firstName = (fullName: string) => fullName.split(" ")[0] ?? fullName;

/** Anotaciones a las que hoy se les puede ofrecer una hora (aún sin aviso). */
export function waitlistReady(waitlist: WaitlistEntry[]) {
  return waitlist.flatMap((entry) =>
    !entry.notified_at && entry.freeTimes.length > 0 && isContactable(entry.clients) ? [{ entry, client: entry.clients }] : [],
  );
}

export function PendingMessagesSection({ messages, waitlist, timeZone, businessName, slug, reviewUrl }: Props) {
  const { reminders, reviews } = messages;
  const freed = waitlistReady(waitlist);
  const total = reminders.length + reviews.length + freed.length;
  if (total === 0) {
    return waitlist.length > 0 ? (
      <Link href="/app/espera" className="text-sm text-muted-foreground underline underline-offset-2">
        Lista de espera ({waitlist.length}): sin horas libres por ahora
      </Link>
    ) : null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Mensajes por enviar ({total})</CardTitle>
        <CardDescription>Se abren en tu WhatsApp con el texto listo. Al enviarlos salen de esta lista.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {reminders.length > 0 && (
          <section>
            <h3 className="text-sm font-medium text-muted-foreground">Recordatorios</h3>
            <ul className="divide-y">
              {reminders.map(({ kind, appointment, client }) => {
                const time = formatTime(appointment.starts_at, timeZone);
                const serviceName = appointment.services?.name ?? "tu servicio";
                const message = reminderMessage({
                  clientName: firstName(client.full_name),
                  businessName,
                  serviceName,
                  when: kind === "24h" ? `mañana a las ${time}` : `hoy a las ${time}`,
                  appointmentUrl: absoluteUrl(`/cita/${appointment.public_token}`),
                });
                const target = { appointmentId: appointment.id, kind };
                return (
                  <MessageItem
                    key={`${appointment.id}-${kind}`}
                    title={client.full_name}
                    detail={`${kind === "24h" ? "Mañana" : "Hoy"} ${time} · ${serviceName}${appointment.status === "pendiente" ? " · sin confirmar" : ""}`}
                    whatsappHref={whatsappLink(client.phone_e164, message)}
                    onLog={logMessageAction.bind(null, target)}
                    onUndo={undoMessageAction.bind(null, target)}
                  />
                );
              })}
            </ul>
          </section>
        )}

        {freed.length > 0 && (
          <section>
            <h3 className="text-sm font-medium text-muted-foreground">Lista de espera: se liberó una hora</h3>
            <ul className="divide-y">
              {freed.map(({ entry, client }) => {
                const day = formatLocalDate(entry.desired_date);
                const serviceName = entry.services?.name ?? "tu servicio";
                const search = new URLSearchParams({ servicio: entry.service_id, fecha: entry.desired_date });
                const message = waitlistMessage({
                  clientName: firstName(client.full_name),
                  businessName,
                  serviceName,
                  day,
                  times: entry.freeTimes,
                  bookingUrl: absoluteUrl(`/reservar/${slug}?${search.toString()}#hora`),
                });
                return (
                  <MessageItem
                    key={entry.id}
                    title={client.full_name}
                    detail={`${formatLocalDate(entry.desired_date, { weekday: "short", day: "numeric", month: "short" })} · ${serviceName} · ${entry.freeTimes.length} hora${entry.freeTimes.length === 1 ? "" : "s"} libre${entry.freeTimes.length === 1 ? "" : "s"}`}
                    whatsappHref={whatsappLink(client.phone_e164, message)}
                    onLog={markWaitlistNotifiedAction.bind(null, entry.id)}
                    onUndo={undoWaitlistNotifiedAction.bind(null, entry.id)}
                    sendLabel="Avisar"
                    canSkip={false}
                  />
                );
              })}
            </ul>
          </section>
        )}

        {reviewUrl && reviews.length > 0 && (
          <section>
            <h3 className="text-sm font-medium text-muted-foreground">Pedir reseña</h3>
            <p className="text-xs text-muted-foreground">Solo clientes que aceptaron promociones, una vez a cada uno.</p>
            <ul className="divide-y">
              {reviews.map(({ appointment, client }) => {
                const day = formatLocalDate(utcToZonedParts(appointment.starts_at, timeZone).date, { weekday: "short", day: "numeric", month: "short" });
                const message = reviewMessage({
                  clientName: firstName(client.full_name),
                  businessName,
                  reviewUrl,
                  optOutUrl: absoluteUrl(`/cita/${appointment.public_token}`),
                });
                const target = { appointmentId: appointment.id, kind: "review" as const };
                return (
                  <MessageItem
                    key={`${appointment.id}-review`}
                    title={client.full_name}
                    detail={`Vino el ${day} · ${appointment.services?.name ?? "Servicio"}`}
                    whatsappHref={whatsappLink(client.phone_e164, message)}
                    onLog={logMessageAction.bind(null, target)}
                    onUndo={undoMessageAction.bind(null, target)}
                  />
                );
              })}
            </ul>
          </section>
        )}

        {waitlist.length > 0 && (
          <Link href="/app/espera" className="text-sm text-muted-foreground underline underline-offset-2">
            Ver lista de espera ({waitlist.length})
          </Link>
        )}
      </CardContent>
    </Card>
  );
}
