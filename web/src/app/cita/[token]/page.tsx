import { CalendarClockIcon, CalendarPlusIcon, MessageCircleIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PUBLIC_OUTLINE, PublicShell } from "@/components/public-shell";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCLP } from "@/lib/money";
import { canCancel, displayName, loadPublicAppointment } from "@/lib/public-booking";
import { formatLocalDate, formatTime, utcToZonedParts } from "@/lib/time";
import { cn } from "@/lib/utils";
import { whatsappLink } from "@/lib/whatsapp";

import { CancelButton } from "./cancel-button";
import { StopPromotionsButton } from "./stop-promotions-button";

// El link es la credencial de la cita: que no lo indexen ni viaje como Referer a otros sitios.
export const metadata: Metadata = {
  title: "Tu hora",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const STATUS: Record<string, { label: string; tone: string }> = {
  pendiente: { label: "Pendiente de confirmación", tone: "bg-amber-100 text-amber-900" },
  confirmada: { label: "Confirmada", tone: "bg-emerald-100 text-emerald-900" },
  completada: { label: "Atendida", tone: "bg-muted text-muted-foreground" },
  cancelada: { label: "Cancelada", tone: "bg-muted text-muted-foreground" },
  no_show: { label: "No asististe", tone: "bg-muted text-muted-foreground" },
};

export default async function AppointmentPage({ params, searchParams }: PageProps<"/cita/[token]">) {
  const { token } = await params;
  const { nueva, cambiada } = await searchParams;
  const appointment = await loadPublicAppointment(token);
  if (!appointment?.barbers || !appointment.services) notFound();

  const barber = appointment.barbers;
  const service = appointment.services;
  const name = displayName(barber);
  const tz = barber.timezone;
  const { date } = utcToZonedParts(appointment.starts_at, tz);
  const when = `${formatLocalDate(date)}, ${formatTime(appointment.starts_at, tz)}`;
  const status = STATUS[appointment.status] ?? STATUS.pendiente;
  const active = appointment.status === "pendiente" || appointment.status === "confirmada";
  const cancellable = canCancel(appointment, barber.cancellation_notice_hours);
  const pending = appointment.status === "pendiente";
  // Pendiente: el mensaje le avisa al barbero que hay una reserva nueva. Confirmada: solo abre la conversación.
  const contact =
    barber.whatsapp_phone && active
      ? whatsappLink(
          barber.whatsapp_phone,
          pending
            ? `Hola! Reservé una hora en ${name}: ${service.name}, ${when}. Mi nombre es ${appointment.clients?.full_name ?? ""}.`
            : `Hola! Te escribo por mi hora de ${service.name} del ${when}.`,
        )
      : null;

  return (
    <PublicShell privacyHref={`/reservar/${barber.slug}/privacidad`}>
      {nueva === "1" && active && (
        <Alert>
          <AlertDescription>
            ¡Listo! Tu hora quedó reservada. Guarda este link: con él puedes ver, cambiar o cancelar tu hora.
          </AlertDescription>
        </Alert>
      )}
      {cambiada === "1" && active && (
        <Alert>
          <AlertDescription>Listo, cambiaste tu hora. {name} la confirmará pronto.</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardDescription>{name}</CardDescription>
          <CardTitle className="text-xl">{service.name}</CardTitle>
          <p className="text-sm first-letter:uppercase">{when}</p>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <span className={`self-start rounded-full px-2.5 py-0.5 text-xs font-medium ${status.tone}`}>{status.label}</span>
          <p className="text-muted-foreground">
            {service.duration_minutes} min
            {appointment.price_charged !== null && ` · ${formatCLP(appointment.price_charged)}`}
            {barber.city && ` · ${barber.city}`}
          </p>
        </CardContent>
      </Card>

      {active && (
        <div className="flex flex-col gap-2">
          {contact && (
            <a
              href={contact}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ variant: pending ? "default" : "outline" }), "h-11", !pending && PUBLIC_OUTLINE)}
            >
              <MessageCircleIcon /> {pending ? `Avisar a ${name} por WhatsApp` : `Escribir a ${name}`}
            </a>
          )}
          <a href={`/cita/${token}/calendario`} className={cn(buttonVariants({ variant: "outline" }), "h-11", PUBLIC_OUTLINE)}>
            <CalendarPlusIcon /> Agregar a mi calendario
          </a>
          {cancellable ? (
            <>
              <Link href={`/cita/${token}/cambiar`} className={cn(buttonVariants({ variant: "outline" }), "h-11", PUBLIC_OUTLINE)}>
                <CalendarClockIcon /> Cambiar hora
              </Link>
              <CancelButton token={token} />
            </>
          ) : (
            <p className="text-center text-xs text-muted-foreground">
              Para cambiar o cancelar con menos de {barber.cancellation_notice_hours} h de aviso, escríbele directo a {name}.
            </p>
          )}
        </div>
      )}

      <Link href={`/reservar/${barber.slug}`} className="text-center text-sm text-muted-foreground underline underline-offset-2">
        Reservar otra hora
      </Link>

      {appointment.clients?.marketing_consent && <StopPromotionsButton token={token} businessName={name} />}
    </PublicShell>
  );
}
