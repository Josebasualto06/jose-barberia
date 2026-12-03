import type { Metadata } from "next";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { displayName } from "@/lib/public-booking";
import { isContactable } from "@/lib/reminders";
import { formatDateTime, formatLocalDate } from "@/lib/time";
import { loadWaitlist } from "@/lib/waitlist";
import { absoluteUrl, waitlistMessage, whatsappLink } from "@/lib/whatsapp";

import { PageHeader } from "../page-header";
import { WaitlistRow } from "./waitlist-row";

export const metadata: Metadata = { title: "Lista de espera · JB Barbería" };

export default async function WaitlistPage() {
  const { supabase } = await requireBarber();
  const barber = await getBarber();
  const entries = await loadWaitlist(supabase, barber, new Date());
  const byDate = Map.groupBy(entries, (entry) => entry.desired_date);
  const publicLink = absoluteUrl(`/reservar/${barber.slug}/espera`);

  return (
    <>
      <PageHeader
        back={{ href: "/app/agenda", label: "Agenda" }}
        title="Lista de espera"
        description="Clientes que quieren hora un día que estaba lleno. Si alguien cancela, avísales por WhatsApp: la hora es de quien la tome primero."
      />
      {entries.length === 0 ? (
        <p className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">
          Nadie en la lista de espera. Tus clientes se anotan desde tu página de reservas
          {publicLink && (
            <>
              {" "}
              (<span className="break-all">{publicLink}</span>)
            </>
          )}
          .
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {[...byDate].map(([date, dayEntries]) => (
            <Card key={date}>
              <CardHeader>
                <CardTitle className="capitalize">{formatLocalDate(date)}</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y">
                  {dayEntries.map((entry) => {
                    const client = entry.clients;
                    const contactable = isContactable(client);
                    const serviceName = entry.services?.name ?? "Servicio";
                    const search = new URLSearchParams({ servicio: entry.service_id, fecha: date });
                    const status = entry.notified_at
                      ? `Avisado el ${formatDateTime(entry.notified_at, barber.timezone)}`
                      : entry.freeTimes.length > 0
                        ? `Hay ${entry.freeTimes.length} hora${entry.freeTimes.length === 1 ? "" : "s"} libre${entry.freeTimes.length === 1 ? "" : "s"}: ${entry.freeTimes.slice(0, 6).join(", ")}`
                        : "Sin horas libres por ahora";
                    return (
                      <WaitlistRow
                        key={entry.id}
                        id={entry.id}
                        clientId={client?.anonymized_at ? null : (client?.id ?? null)}
                        clientName={client?.full_name ?? "Cliente"}
                        detail={`${serviceName}${entry.note ? ` · “${entry.note}”` : ""}`}
                        status={client?.blocked_at ? "Tratamiento de datos bloqueado: no lo contactes." : status}
                        whatsappHref={
                          contactable && entry.freeTimes.length > 0
                            ? whatsappLink(
                                client.phone_e164,
                                waitlistMessage({
                                  clientName: client.full_name.split(" ")[0] ?? client.full_name,
                                  businessName: displayName(barber),
                                  serviceName,
                                  day: formatLocalDate(date),
                                  times: entry.freeTimes,
                                  bookingUrl: absoluteUrl(`/reservar/${barber.slug}?${search.toString()}#hora`),
                                }),
                              )
                            : null
                        }
                      />
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
