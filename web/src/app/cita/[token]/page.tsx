import { CalendarClockIcon, CalendarPlusIcon, CheckIcon, MessageCircleIcon, XIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PUBLIC_OUTLINE, PublicShell } from "@/components/public-shell";
import { formatShortDate } from "@/components/slot-grids";
import { buttonVariants } from "@/components/ui/button";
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
  pendiente: { label: "Pendiente de confirmación", tone: "border border-dashed border-dorado/70 text-dorado" },
  confirmada: { label: "Confirmada", tone: "bg-primary text-primary-foreground" },
  completada: { label: "Atendida", tone: "bg-muted text-arena" },
  cancelada: { label: "Cancelada", tone: "bg-muted text-arena" },
  no_show: { label: "No asististe", tone: "bg-muted text-arena" },
};

const TITLES: Record<string, string> = {
  pendiente: "Tu hora",
  confirmada: "¡Reserva confirmada!",
  completada: "Hora atendida",
  cancelada: "Hora cancelada",
  no_show: "No asististe",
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
  const time = formatTime(appointment.starts_at, tz);
  const when = `${formatLocalDate(date)}, ${time}`;
  const status = STATUS[appointment.status] ?? STATUS.pendiente;
  const active = appointment.status === "pendiente" || appointment.status === "confirmada";
  const cancellable = canCancel(appointment, barber.cancellation_notice_hours);
  const pending = appointment.status === "pendiente";
  const justBooked = nueva === "1" && active;
  const justMoved = cambiada === "1" && active;
  // Una reserva web queda pendiente hasta que el barbero la confirma: no decir "confirmada" antes de tiempo.
  const title = justBooked ? "¡Hora reservada!" : justMoved ? "¡Hora cambiada!" : (TITLES[appointment.status] ?? TITLES.pendiente);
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

  const details = [
    { label: "Servicio", value: service.name },
    { label: "Fecha", value: `${formatShortDate(date)} · ${time}` },
    { label: "Duración", value: `${service.duration_minutes} min` },
    { label: "Barbería", value: barber.city ? `${name}, ${barber.city}` : name },
  ];

  return (
    <PublicShell homeHref={`/reservar/${barber.slug}`} privacyHref={`/reservar/${barber.slug}/privacidad`}>
      <header className="flex flex-col items-center gap-4 pt-4 text-center">
        <span
          aria-hidden
          className={cn(
            "flex size-24 items-center justify-center rounded-full border-[1.5px]",
            active ? "border-dorado text-dorado" : "border-linea text-arena",
          )}
        >
          {appointment.status === "cancelada" || appointment.status === "no_show" ? (
            <XIcon className="size-10" strokeWidth={1.7} />
          ) : (
            <CheckIcon className="size-10" strokeWidth={1.7} />
          )}
        </span>
        <h1 className="title-display text-[40px] leading-[1.05] text-marfil">{title}</h1>
        <div className="flex flex-col items-center gap-3">
          {justBooked && (
            <p className="text-[15px] text-arena">Tu hora quedó reservada. Guarda este link: con él puedes ver, cambiar o cancelar tu hora.</p>
          )}
          {justMoved && <p className="text-[15px] text-arena">Listo, cambiaste tu hora. {name} la confirmará pronto.</p>}
          {!justBooked && !justMoved && appointment.status === "confirmada" && <p className="text-[15px] text-arena">Te esperamos en {name}</p>}
          <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", status.tone)}>{status.label}</span>
        </div>
      </header>

      <dl className="rounded-xl border border-linea bg-carbon px-5 text-[15px]">
        {details.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-4 border-b border-linea py-4">
            <dt className="text-arena">{row.label}</dt>
            <dd className="text-right font-semibold text-marfil first-letter:uppercase">{row.value}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-4 py-4">
          <dt className="text-arena">Total</dt>
          <dd className="text-[17px] font-semibold text-dorado tabular-nums">
            {appointment.price_charged !== null ? formatCLP(appointment.price_charged) : "—"}
          </dd>
        </div>
      </dl>

      {active && (
        <div className="flex flex-col gap-3">
          {contact && (
            <a
              href={contact}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ variant: pending ? "default" : "outline", size: "cta" }), !pending && PUBLIC_OUTLINE)}
            >
              <MessageCircleIcon strokeWidth={1.7} /> {pending ? `Avisar a ${name} por WhatsApp` : `Escribir a ${name}`}
            </a>
          )}
          <a
            href={`/cita/${token}/calendario`}
            className={cn(buttonVariants({ variant: contact && pending ? "outline" : "default", size: "cta" }), contact && pending && PUBLIC_OUTLINE)}
          >
            <CalendarPlusIcon strokeWidth={1.7} /> Agregar a mi calendario
          </a>
          {cancellable ? (
            <>
              <Link href={`/cita/${token}/cambiar`} className={cn(buttonVariants({ variant: "outline", size: "cta" }), PUBLIC_OUTLINE)}>
                <CalendarClockIcon strokeWidth={1.7} /> Cambiar hora
              </Link>
              <CancelButton token={token} />
            </>
          ) : (
            <p className="text-center text-xs text-arena">
              Para cambiar o cancelar con menos de {barber.cancellation_notice_hours} h de aviso, escríbele directo a {name}.
            </p>
          )}
        </div>
      )}

      <Link href={`/reservar/${barber.slug}`} className="inline-flex min-h-11 items-center justify-center text-sm text-arena underline underline-offset-4 hover:text-marfil">
        {active ? "Volver al inicio" : "Reservar otra hora"}
      </Link>

      {appointment.clients?.marketing_consent && <StopPromotionsButton token={token} businessName={name} />}
    </PublicShell>
  );
}
