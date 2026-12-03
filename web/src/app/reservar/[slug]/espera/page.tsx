import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PublicShell } from "@/components/public-shell";
import { isRealDate } from "@/lib/booking-window";
import { displayName, loadBookableServices, loadPublicBarber, turnstileKeys } from "@/lib/public-booking";
import { addDaysToDate, utcToZonedParts } from "@/lib/time";

import { WaitlistForm } from "./waitlist-form";

export const metadata: Metadata = { title: "Lista de espera" };

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);

export default async function WaitlistPage({ params, searchParams }: PageProps<"/reservar/[slug]/espera">) {
  const { slug } = await params;
  const query = await searchParams;
  const barber = await loadPublicBarber(slug);
  if (!barber) notFound();

  const name = displayName(barber);
  const services = await loadBookableServices(barber.id);
  const today = utcToZonedParts(new Date(), barber.timezone).date;
  const maxDate = addDaysToDate(today, barber.max_advance_days);
  const requested = one(query.fecha);
  const defaultDate = isRealDate(requested) && requested >= today && requested <= maxDate ? requested : today;
  const defaultServiceId = services.find((service) => service.id === one(query.servicio))?.id ?? services[0]?.id ?? "";
  const keys = turnstileKeys();

  return (
    <PublicShell privacyHref={`/reservar/${slug}/privacidad`}>
      <header>
        <p className="text-sm text-muted-foreground">{name}</p>
        <h1 className="text-2xl font-semibold tracking-tight">Lista de espera</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          ¿El día que quieres está lleno? Anótate y, si alguien cancela, te avisamos por WhatsApp. No es una reserva: la hora
          es de quien la tome primero.
        </p>
      </header>

      {services.length === 0 || !keys ? (
        <p className="text-sm text-muted-foreground">La lista de espera no está disponible en este momento.</p>
      ) : (
        <WaitlistForm
          slug={slug}
          siteKey={keys.siteKey}
          businessName={name}
          services={services.map((service) => ({ id: service.id, name: service.name }))}
          defaultServiceId={defaultServiceId}
          defaultDate={defaultDate}
          minDate={today}
          maxDate={maxDate}
        />
      )}

      <Link href={`/reservar/${slug}`} className="text-center text-sm text-muted-foreground underline underline-offset-2">
        Volver a reservar
      </Link>
    </PublicShell>
  );
}
