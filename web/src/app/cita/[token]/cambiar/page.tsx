import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PublicShell, PublicTitle } from "@/components/public-shell";
import { DayGrid, TimeGrid } from "@/components/slot-grids";
import { buttonVariants } from "@/components/ui/button";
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
      <PublicShell homeHref={`/reservar/${barber.slug}`} privacyHref={`/reservar/${barber.slug}/privacidad`}>
        <PublicTitle eyebrow={name} title="Ya no se puede cambiar online">
          Los cambios se hacen con al menos {barber.cancellation_notice_hours} h de anticipación. Escríbele directo a {name}.
        </PublicTitle>
        <Link href={back} className="inline-flex min-h-11 items-center justify-center text-sm text-arena underline underline-offset-4 hover:text-marfil">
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
    <PublicShell homeHref={`/reservar/${barber.slug}`} privacyHref={`/reservar/${barber.slug}/privacidad`}>
      <PublicTitle eyebrow={name} title="Cambiar mi hora">
        {appointment.services.name} · ahora: {current}
      </PublicTitle>

      <section id="dia" className="flex scroll-mt-4 flex-col gap-4">
        <h2 className="sr-only">Elige el nuevo día</h2>
        {openDays.length === 0 ? (
          <p className="rounded-xl border border-dashed border-linea bg-carbon py-6 text-center text-sm text-arena">
            No quedan horas libres en estas fechas.
          </p>
        ) : (
          <DayGrid days={openDays} selected={date} hrefFor={(day) => href({ fecha: day }, "hora")} />
        )}
        {(dates.previous || dates.next) && (
          <div className="flex justify-between">
            {dates.previous ? (
              <Link href={href({ desde: dates.previous }, "dia")} className={buttonVariants({ variant: "ghost", className: "h-11 text-arena" })}>
                <ChevronLeftIcon /> Fechas anteriores
              </Link>
            ) : (
              <span />
            )}
            {dates.next && (
              <Link href={href({ desde: dates.next }, "dia")} className={buttonVariants({ variant: "ghost", className: "h-11 text-arena" })}>
                Más fechas <ChevronRightIcon />
              </Link>
            )}
          </div>
        )}
      </section>

      {date && (
        <section id="hora" className="flex scroll-mt-4 flex-col gap-4">
          <h2 className="eyebrow">
            Horarios disponibles<span className="sr-only"> · {formatLocalDate(date)}</span>
          </h2>
          {slots.length === 0 ? (
            <p className="text-sm text-arena">Ya no quedan horas ese día. Elige otro.</p>
          ) : (
            <TimeGrid times={slots.map((item) => item.time)} selected={slot?.time} hrefFor={(time) => href({ fecha: date, hora: time }, "confirmar")} />
          )}
        </section>
      )}

      {date && slot && (
        <section id="confirmar" className="flex scroll-mt-4 flex-col gap-4">
          <h2 className="eyebrow">Nueva hora</h2>
          <div className="rounded-xl border border-dorado bg-dorado-oscuro px-5 py-4 text-[15px]">
            <p className="font-semibold text-marfil first-letter:uppercase">
              {formatLocalDate(date)}, {slot.time}
            </p>
            <p className="text-sm text-arena first-letter:uppercase">antes: {current}</p>
          </div>
          <ConfirmReschedule token={token} startsAt={slot.start.toISOString()} />
          <p className="text-xs text-arena">Tu hora queda pendiente hasta que {name} confirme el cambio.</p>
        </section>
      )}

      <Link href={back} className="inline-flex min-h-11 items-center justify-center text-sm text-arena underline underline-offset-4 hover:text-marfil">
        Mantener mi hora actual
      </Link>
    </PublicShell>
  );
}
