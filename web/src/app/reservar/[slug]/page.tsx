import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PUBLIC_OUTLINE, PublicShell } from "@/components/public-shell";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { freeSlotsByDay } from "@/lib/agenda";
import type { Slot } from "@/lib/availability";
import { bookingWindow, isRealDate } from "@/lib/booking-window";
import { formatCLP } from "@/lib/money";
import { DAYS_PER_PAGE, displayName, loadBookableServices, loadPublicBarber, turnstileKeys } from "@/lib/public-booking";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatLocalDate, utcToZonedParts } from "@/lib/time";
import { cn } from "@/lib/utils";
import { whatsappLink } from "@/lib/whatsapp";

import { BookingForm } from "./booking-form";

export async function generateMetadata({ params }: PageProps<"/reservar/[slug]">): Promise<Metadata> {
  const barber = await loadPublicBarber((await params).slug);
  if (!barber) return { title: "Reservar hora" };
  const name = displayName(barber);
  return { title: `Reservar hora · ${name}`, description: `Reserva tu hora en ${name}${barber.city ? `, ${barber.city}` : ""}.` };
}

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);

function Step({ n, title, children, id }: { n: number; title: string; children: React.ReactNode; id: string }) {
  return (
    <section id={id} className="flex scroll-mt-4 flex-col gap-3">
      <h2 className="font-semibold">
        <span className="mr-2 inline-flex size-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export default async function BookingPage({ params, searchParams }: PageProps<"/reservar/[slug]">) {
  const { slug } = await params;
  const query = await searchParams;
  const barber = await loadPublicBarber(slug);
  if (!barber) notFound();

  const name = displayName(barber);
  const tz = barber.timezone;
  const services = await loadBookableServices(barber.id);
  const service = services.find((item) => item.id === one(query.servicio)) ?? (services.length === 1 ? services[0] : undefined);

  const today = utcToZonedParts(new Date(), tz).date;
  const dates = bookingWindow(today, barber.max_advance_days, one(query.desde), DAYS_PER_PAGE);
  const byDay = service
    ? await freeSlotsByDay(createAdminClient(), { barber, serviceId: service.id, from: dates.from, days: dates.days, publicBooking: true })
    : new Map<string, Slot[]>();
  const openDays = [...byDay].filter(([, slots]) => slots.length > 0).map(([date]) => date);

  const requestedDate = one(query.fecha);
  const date = isRealDate(requestedDate) && byDay.has(requestedDate) ? requestedDate : undefined;
  const slots = date ? (byDay.get(date) ?? []) : [];
  const requestedTime = one(query.hora);
  const slot = slots.find((item) => item.time === requestedTime);
  // Se la ganó otra persona (o el link es viejo): avisar en vez de esconder el formulario sin explicación.
  const lostTime = !slot && requestedTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(requestedTime) ? requestedTime : null;

  const href = (next: Record<string, string | undefined>, anchor: string) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries({ servicio: service?.id, desde: dates.from, ...next })) {
      if (value) search.set(key, value);
    }
    return `/reservar/${slug}?${search.toString()}#${anchor}`;
  };
  const keys = turnstileKeys();
  if (!keys) console.error("[reservar] Turnstile sin configurar en producción: reserva online desactivada.");
  const contact = barber.whatsapp_phone ? whatsappLink(barber.whatsapp_phone, `Hola! Quiero reservar una hora en ${name}.`) : null;

  return (
    <PublicShell privacyHref={`/reservar/${slug}/privacidad`}>
      <header>
        <p className="text-sm text-muted-foreground">Reserva tu hora en</p>
        <h1 className="text-2xl font-semibold tracking-tight">{name}</h1>
        {(barber.city || barber.instagram) && (
          <p className="mt-1 text-sm text-muted-foreground">
            {barber.city}
            {barber.city && barber.instagram && " · "}
            {barber.instagram && (
              <a href={`https://instagram.com/${barber.instagram}`} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                @{barber.instagram}
              </a>
            )}
          </p>
        )}
      </header>

      {services.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Aún no hay horas online</CardTitle>
            <CardDescription>{name} todavía no publica sus servicios para reservar por aquí.</CardDescription>
          </CardHeader>
          {contact && (
            <CardContent>
              <a href={contact} className={buttonVariants({ className: "h-10" })}>
                Escribir por WhatsApp
              </a>
            </CardContent>
          )}
        </Card>
      ) : (
        <>
          <Step n={1} title="Elige el servicio" id="servicio">
            <ul className="flex flex-col gap-2">
              {services.map((item) => {
                const selected = item.id === service?.id;
                return (
                  <li key={item.id}>
                    <Link
                      href={href({ servicio: item.id, desde: undefined }, "dia")}
                      aria-current={selected ? "true" : undefined}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-sm transition-colors hover:bg-muted",
                        selected && "border-primary ring-1 ring-primary",
                      )}
                    >
                      <span>
                        <span className="block font-medium">{item.name}</span>
                        <span className="text-muted-foreground">
                          {item.duration_minutes} min · {formatCLP(item.price)}
                        </span>
                      </span>
                      {selected && <CheckIcon className="size-5 text-primary" aria-hidden />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Step>

          {service && (
            <Step n={2} title="Elige el día" id="dia">
              {openDays.length === 0 ? (
                <p className="rounded-xl border border-dashed bg-card py-6 text-center text-sm text-muted-foreground">
                  No quedan horas libres en estas fechas.
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {openDays.map((day) => (
                    <Link
                      key={day}
                      href={href({ fecha: day }, "hora")}
                      aria-current={day === date ? "date" : undefined}
                      className={cn(buttonVariants({ variant: day === date ? "default" : "outline" }), "h-12 flex-col gap-0", day !== date && PUBLIC_OUTLINE)}
                    >
                      <span className="text-xs font-normal capitalize">{formatLocalDate(day, { weekday: "short" })}</span>
                      <span>{formatLocalDate(day, { day: "numeric", month: "short" })}</span>
                    </Link>
                  ))}
                </div>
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
            </Step>
          )}

          {service && date && (
            <Step n={3} title={`Elige la hora · ${formatLocalDate(date)}`} id="hora">
              {lostTime && (
                <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  La hora de las {lostTime} ya no está disponible. Elige otra.
                </p>
              )}
              {slots.length === 0 ? (
                <p className="text-sm text-muted-foreground">Ya no quedan horas ese día. Elige otro.</p>
              ) : (
                <div className="grid grid-cols-4 gap-2">
                  {slots.map((item) => (
                    <Link
                      key={item.time}
                      href={href({ fecha: date, hora: item.time }, "datos")}
                      aria-current={item.time === slot?.time ? "time" : undefined}
                      className={cn(
                        buttonVariants({ variant: item.time === slot?.time ? "default" : "outline" }),
                        "h-10 tabular-nums",
                        item.time !== slot?.time && PUBLIC_OUTLINE,
                      )}
                    >
                      {item.time}
                    </Link>
                  ))}
                </div>
              )}
            </Step>
          )}

          {service && date && slot && (
            <Step n={4} title="Tus datos" id="datos">
              <Card size="sm">
                <CardContent className="text-sm">
                  <p className="font-medium">{service.name}</p>
                  <p className="text-muted-foreground first-letter:uppercase">
                    {formatLocalDate(date)}, {slot.time} · {service.duration_minutes} min · {formatCLP(service.price)}
                  </p>
                </CardContent>
              </Card>
              {keys ? (
                <BookingForm slug={slug} serviceId={service.id} startsAt={slot.start.toISOString()} siteKey={keys.siteKey} businessName={name} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  La reserva online no está disponible en este momento.{" "}
                  {contact && (
                    <a href={contact} className="underline underline-offset-2">
                      Escríbele por WhatsApp
                    </a>
                  )}
                </p>
              )}
              <p className="text-xs text-muted-foreground">Tu hora queda pendiente hasta que {name} la confirme.</p>
            </Step>
          )}
        </>
      )}
    </PublicShell>
  );
}
