import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PendingMessages } from "@/lib/pending-messages";
import { formatLocalDate, formatTime, utcToZonedParts } from "@/lib/time";
import { absoluteUrl, reminderMessage, reviewMessage, whatsappLink } from "@/lib/whatsapp";

import { MessageItem } from "./message-item";

type Props = {
  messages: PendingMessages;
  timeZone: string;
  businessName: string;
  reviewUrl: string | null;
};

const firstName = (fullName: string) => fullName.split(" ")[0] ?? fullName;

export function PendingMessagesSection({ messages, timeZone, businessName, reviewUrl }: Props) {
  const { reminders, reviews } = messages;
  if (reminders.length === 0 && reviews.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Mensajes por enviar ({reminders.length + reviews.length})</CardTitle>
        <CardDescription>Se abren en tu WhatsApp con el texto listo. Al enviarlos salen de esta lista.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {reminders.length > 0 && (
          <section>
            <h3 className="text-sm font-medium text-muted-foreground">Recordatorios</h3>
            <ul className="divide-y">
              {reminders.map(({ kind, appointment, client }) => {
                const time = formatTime(appointment.starts_at, timeZone);
                const when = kind === "24h" ? `mañana a las ${time}` : `hoy a las ${time}`;
                const serviceName = appointment.services?.name ?? "tu servicio";
                const message = reminderMessage({
                  clientName: firstName(client.full_name),
                  businessName,
                  serviceName,
                  when,
                  appointmentUrl: absoluteUrl(`/cita/${appointment.public_token}`),
                });
                return (
                  <MessageItem
                    key={`${appointment.id}-${kind}`}
                    appointmentId={appointment.id}
                    kind={kind}
                    title={client.full_name}
                    detail={`${kind === "24h" ? "Mañana" : "Hoy"} ${time} · ${serviceName}${appointment.status === "pendiente" ? " · sin confirmar" : ""}`}
                    whatsappHref={whatsappLink(client.phone_e164, message)}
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
                return (
                  <MessageItem
                    key={`${appointment.id}-review`}
                    appointmentId={appointment.id}
                    kind="review"
                    title={client.full_name}
                    detail={`Vino el ${day} · ${appointment.services?.name ?? "Servicio"}`}
                    whatsappHref={whatsappLink(client.phone_e164, message)}
                  />
                );
              })}
            </ul>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
