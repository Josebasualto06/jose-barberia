import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PublicShell } from "@/components/public-shell";
import { DayGrid, TimeGrid } from "@/components/slot-grids";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { freeSlotsByDay } from "@/lib/agenda";
import { bookingWindow, isRealDate } from "@/lib/booking-window";
import { canCancel, DAYS_PER_PAGE, displayName, loadPublicAppointment } from "@/lib/public-booking";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatLocalDate, formatTime, utcToZonedParts } from "@/lib/time";

import { ConfirmReschedule } from "./confirm-reschedule";

// Misma credencial que /cita/[token]: ni indexar ni enviarla como Referer.
export const metadata: Metadata = {
  title: "Cambiar mi hora",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);

export default async function ReschedulePage({ params, searchParams }: PageProps<"/cita/[token]/cambiar">) {
  const { token } = await params;
  const query = await searchParams;
  const appointment = await loadPublicAppointment(token);
  if (!appointment?.barbers || !appointment.services) notFound();

  const barber = appointment.barbers;
  const tz = barber.timezone;
  const name = displayName(barber);
  const current = `${formatLocalDate(utcToZonedParts(appointment.starts_at, tz).date)}, ${formatTime(appointment.starts_at, tz)}`;
  const back = `/cita/${token}`;

  if (!canCancel(appointment, barber.cancellation_notice_hours)) {
    return (
      <PublicShell privacyHref={`/reservar/${barber.slug}/privacidad`}>
        <Card>
          <CardHeader>
            <CardTitle>Ya no se puede cambiar online</CardTitle>
            <CardDescription>
              Los cambios se hacen con al menos {barber.cancellation_notice_hours} h de anticipación. Escríbele directo a {name}.
            </CardDescription>
          </CardHeader>
        </Card>
        <Link href={back} className="text-center text-sm text-muted-foreground underline underline-offset-2">
          Volver a mi hora
        </Link>
      </PublicShell>
    );
  }

  const today = utcToZonedParts(new Date(), tz).date;
  const dates = bookingWindow(today, barber.max_advance_days, one(query.desde), DAYS_PER_PAGE);
  const byDay = await freeSlotsByDay(createAdminClient(), {
    barber,
    serviceId: appointment.service_id,
    from: dates.from,
    days: dates.days,
    publicBooking: true,
    excludeAppointmentId: appointment.id,
  });
  const openDays = [...byDay].filter(([, slots]) => slots.length > 0).map(([date]) => date);
  const requestedDate = one(query.fecha);
  const date = isRealDate(requestedDate) && byDay.has(requestedDate) ? requestedDate : undefined;
  const slots = date ? (byDay.get(date) ?? []) : [];
  const slot = slots.find((item) => item.time === one(query.hora));

  const href = (next: Record<string, string | undefined>, anchor: string) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries({ desde: dates.from, ...next })) {
      if (value) search.set(key, value);
    }
    return `/cita/${token}/cambiar?${search.toString()}#${anchor}`;
  };

  return (
    <PublicShell privacyHref={`/reservar/${barber.slug}/privacidad`}>
      <header>
        <p className="text-sm text-muted-foreground">{name}</p>
        <h1 className="text-2xl font-semibold tracking-tight">Cambiar mi hora</h1>
        <p className="mt-1 text-sm text-muted-foreground first-letter:uppercase">
          {appointment.services.name} · ahora: {current}
        </p>
      </header>

      <section id="dia" className="flex scroll-mt-4 flex-col gap-3">
        <h2 className="font-semibold">Elige el nuevo día</h2>
        {openDays.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-card py-6 text-center text-sm text-muted-foreground">
            No quedan horas libres en estas fechas.
          </p>
        ) : (
          <DayGrid days={openDays} selected={date} hrefFor={(day) => href({ fecha: day }, "hora")} />
        )}
        {(dates.previous || dates.next) && (
          <div className="flex justify-between">
            {dates.previous ? (
              <Link href={href({ desde: dates.previous }, "dia")} className={buttonVariants({ variant: "ghost", className: "h-10" })}>
                <ChevronLeftIcon /> Fechas anteriores
              </Link>
            ) : (
              <span />
            )}
            {dates.next && (
              <Link href={href({ desde: dates.next }, "dia")} className={buttonVariants({ variant: "ghost", className: "h-10" })}>
                Más fechas <ChevronRightIcon />
              </Link>
            )}
          </div>
        )}
      </section>

      {date && (
        <section id="hora" className="flex scroll-mt-4 flex-col gap-3">
          <h2 className="font-semibold">Elige la hora · {formatLocalDate(date)}</h2>
          {slots.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ya no quedan horas ese día. Elige otro.</p>
          ) : (
            <TimeGrid times={slots.map((item) => item.time)} selected={slot?.time} hrefFor={(time) => href({ fecha: date, hora: time }, "confirmar")} />
          )}
        </section>
      )}

      {date && slot && (
        <section id="confirmar" className="flex scroll-mt-4 flex-col gap-3">
          <Card size="sm">
            <CardContent className="text-sm">
              <p className="font-medium">Nueva hora</p>
              <p className="text-muted-foreground first-letter:uppercase">
                {formatLocalDate(date)}, {slot.time} · antes: {current}
              </p>
            </CardContent>
          </Card>
          <ConfirmReschedule token={token} startsAt={slot.start.toISOString()} />
          <p className="text-xs text-muted-foreground">Tu hora queda pendiente hasta que {name} confirme el cambio.</p>
        </section>
      )}

      <Link href={back} className="text-center text-sm text-muted-foreground underline underline-offset-2">
        Mantener mi hora actual
      </Link>
    </PublicShell>
  );
}
