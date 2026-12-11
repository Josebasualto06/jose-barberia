import { AtSignIcon, ChevronLeftIcon, ChevronRightIcon, MapPinIcon, MessageCircleIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Seal } from "@/components/brand";
import { PUBLIC_OUTLINE, PublicShell, PublicTitle } from "@/components/public-shell";
import { DayGrid, formatShortDate, TimeGrid } from "@/components/slot-grids";
import { buttonVariants } from "@/components/ui/button";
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

const NAV_LINK = "inline-flex min-h-11 items-center text-[15px] text-marfil transition-colors hover:text-dorado";

export default async function BookingPage({ params, searchParams }: PageProps<"/reservar/[slug]">) {
  const { slug } = await params;
  const query = await searchParams;
  const barber = await loadPublicBarber(slug);
  if (!barber) notFound();

  const name = displayName(barber);
  const tz = barber.timezone;
  const services = await loadBookableServices(barber.id);
  const service = services.find((item) => item.id === one(query.servicio));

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

  const home = `/reservar/${slug}`;
  const href = (next: Record<string, string | undefined>, anchor?: string) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries({ servicio: service?.id, desde: dates.from, ...next })) {
      if (value) search.set(key, value);
    }
    return `${home}?${search.toString()}${anchor ? `#${anchor}` : ""}`;
  };
  const keys = turnstileKeys();
  if (!keys) console.error("[reservar] Turnstile sin configurar en producción: reserva online desactivada.");
  const contact = barber.whatsapp_phone ? whatsappLink(barber.whatsapp_phone, `Hola! Quiero reservar una hora en ${name}.`) : null;
  const instagram = barber.instagram ? `https://instagram.com/${barber.instagram}` : null;
  const privacyHref = `${home}/privacidad`;

  // Portada: sello, ciudad, servicios y contacto; siempre se muestra, aunque haya un solo servicio. Con uno solo,
  // "Reservar hora" lleva directo a elegir el día (sin pasar por la lista).
  if (!service) {
    const reserveHref = services.length === 1 ? href({ servicio: services[0]!.id, desde: undefined }) : "#servicios";
    return (
      <PublicShell
        wide
        homeHref={home}
        privacyHref={privacyHref}
        nav={
          <nav aria-label="Secciones" className="hidden items-center gap-10 md:flex">
            <a href="#servicios" className={NAV_LINK}>
              Servicios
            </a>
            {(barber.city || instagram || contact) && (
              <a href="#ubicacion" className={NAV_LINK}>
                Ubicación
              </a>
            )}
            <Link href={reserveHref} className={buttonVariants({ className: "h-12 px-8 text-[15px] font-semibold" })}>
              Reservar
            </Link>
          </nav>
        }
      >
        <section className="grid items-center gap-10 md:grid-cols-[1fr_auto] md:gap-16 md:py-6">
          <Seal className="mx-auto w-56 md:order-last md:w-[380px] lg:w-[440px]" />
          <div className="flex flex-col items-center gap-6 text-center md:items-start md:text-left">
            <h1 className="eyebrow">
              {name}
              {barber.city && ` · ${barber.city}`}
            </h1>
            <p className="font-monogram text-[46px] leading-[1.02] font-semibold text-marfil md:text-[64px]">
              Profesional.
              <br />
              Tradición.
              <br />
              Estilo.
            </p>
            {(barber.city || instagram) && (
              <p className="text-[15px] text-arena">
                {barber.city}
                {barber.city && instagram && " · "}
                {instagram && (
                  <a href={instagram} target="_blank" rel="noreferrer" className="underline-offset-4 hover:text-marfil hover:underline">
                    @{barber.instagram}
                  </a>
                )}
              </p>
            )}
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Link href={reserveHref} className={buttonVariants({ size: "cta" })}>
                Reservar hora
              </Link>
              {contact ? (
                <a href={contact} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline", size: "cta" }), PUBLIC_OUTLINE)}>
                  <MessageCircleIcon strokeWidth={1.7} /> Escribir por WhatsApp
                </a>
              ) : (
                <a href="#servicios" className={cn(buttonVariants({ variant: "outline", size: "cta" }), PUBLIC_OUTLINE)}>
                  Ver servicios
                </a>
              )}
            </div>
          </div>
        </section>

        <section id="servicios" className="flex scroll-mt-6 flex-col gap-6 border-t border-linea pt-10">
          <h2 className="title-display text-[48px] text-marfil md:text-[56px]">Servicios</h2>
          {services.length === 0 ? (
            <div className="flex flex-col gap-4 rounded-xl border border-linea bg-carbon p-6">
              <p className="text-[17px] font-semibold">Aún no hay horas online</p>
              <p className="text-sm text-arena">{name} todavía no publica sus servicios para reservar por aquí.</p>
              {contact && (
                <a href={contact} className={cn(buttonVariants({ size: "cta" }), "self-start")}>
                  Escribir por WhatsApp
                </a>
              )}
            </div>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {services.map((item) => (
                <li key={item.id}>
                  <Link
                    href={href({ servicio: item.id, desde: undefined })}
                    className="group flex min-h-[88px] items-center gap-4 rounded-xl border border-linea bg-carbon px-5 py-4 transition-colors outline-none hover:border-dorado/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[17px] font-semibold text-marfil">{item.name}</span>
                      <span className="text-sm text-arena">{item.duration_minutes} min</span>
                    </span>
                    <span className="text-[17px] font-semibold text-dorado tabular-nums">{formatCLP(item.price)}</span>
                    <span
                      aria-hidden
                      className="flex size-11 shrink-0 items-center justify-center rounded-full border border-dorado text-dorado transition-colors group-hover:bg-primary group-hover:text-primary-foreground"
                    >
                      <PlusIcon className="size-5" strokeWidth={1.7} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {(barber.city || instagram || contact) && (
          <section id="ubicacion" className="flex scroll-mt-6 flex-col gap-4 border-t border-linea pt-10">
            <h2 className="eyebrow">Ubicación y contacto</h2>
            <ul className="flex flex-col gap-1 text-[15px] text-marfil">
              {barber.city && (
                <li className="flex min-h-11 items-center gap-3">
                  <MapPinIcon className="size-5 text-dorado" strokeWidth={1.7} aria-hidden /> {barber.city}, Chile
                </li>
              )}
              {instagram && (
                <li>
                  <a href={instagram} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-3 hover:text-dorado">
                    <AtSignIcon className="size-5 text-dorado" strokeWidth={1.7} aria-hidden /> @{barber.instagram}
                  </a>
                </li>
              )}
              {contact && (
                <li>
                  <a href={contact} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-3 hover:text-dorado">
                    <MessageCircleIcon className="size-5 text-dorado" strokeWidth={1.7} aria-hidden /> WhatsApp
                  </a>
                </li>
              )}
            </ul>
          </section>
        )}
      </PublicShell>
    );
  }

  return (
    <PublicShell homeHref={home} privacyHref={privacyHref} bottomBar={Boolean(slot && keys)}>
      <PublicTitle
        eyebrow={name}
        title="Reservar hora"
        back={
          <Link
            href={services.length > 1 ? `${home}#servicios` : home}
            aria-label={services.length > 1 ? "Volver a los servicios" : "Volver al inicio"}
            className="-ml-3 flex size-11 shrink-0 items-center justify-center rounded-full text-marfil hover:text-dorado"
          >
            <ChevronLeftIcon className="size-7" strokeWidth={1.7} />
          </Link>
        }
      >
        {service.name} · {formatCLP(service.price)} · {service.duration_minutes} min
      </PublicTitle>

      <section id="dia" className="flex scroll-mt-4 flex-col gap-4">
        <h2 className="sr-only">Elige el día</h2>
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
        {keys && (
          <p className="text-sm text-arena">
            ¿El día que quieres está lleno?{" "}
            <Link href={`${home}/espera?servicio=${service.id}`} className="text-dorado underline underline-offset-4">
              Anótate en la lista de espera
            </Link>{" "}
            y te avisamos si se libera una hora.
          </p>
        )}
      </section>

      {date && (
        <section id="hora" className="flex scroll-mt-4 flex-col gap-4">
          <h2 className="eyebrow">
            Horarios disponibles<span className="sr-only"> · {formatLocalDate(date)}</span>
          </h2>
          {lostTime && (
            <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
              La hora de las {lostTime} ya no está disponible. Elige otra.
            </p>
          )}
          {slots.length === 0 ? (
            <p className="text-sm text-arena">Ya no quedan horas ese día. Elige otro.</p>
          ) : (
            <TimeGrid times={slots.map((item) => item.time)} selected={slot?.time} hrefFor={(time) => href({ fecha: date, hora: time }, "datos")} />
          )}
        </section>
      )}

      {date && slot && (
        <section id="datos" className="flex scroll-mt-4 flex-col gap-4">
          <h2 className="eyebrow">Tus datos</h2>
          {keys ? (
            <BookingForm
              slug={slug}
              serviceId={service.id}
              startsAt={slot.start.toISOString()}
              siteKey={keys.siteKey}
              businessName={name}
              summary={`${formatShortDate(date)}, ${slot.time}`}
            />
          ) : (
            <p className="text-sm text-arena">
              La reserva online no está disponible en este momento.{" "}
              {contact && (
                <a href={contact} className="text-dorado underline underline-offset-4">
                  Escríbele por WhatsApp
                </a>
              )}
            </p>
          )}
          <p className="text-xs text-arena">Tu hora queda pendiente hasta que {name} la confirme.</p>
        </section>
      )}
    </PublicShell>
  );
}
