import { CheckCircle2Icon, CircleIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadAppointments, loadPendingWebBookings } from "@/lib/agenda";
import { dayBoundsUtc } from "@/lib/availability";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { formatCLP } from "@/lib/money";
import { loadPendingMessages } from "@/lib/pending-messages";
import { displayName } from "@/lib/public-booking";
import { loadWaitlist } from "@/lib/waitlist";
import { formatLocalDate, formatTime, utcToZonedParts } from "@/lib/time";

import { AppointmentCard } from "./agenda/appointment-card";
import { PendingMessagesSection } from "./pending-messages-section";

export const metadata: Metadata = { title: "Hoy · JB.Barber" };

const PROVISIONAL_SLUG = /^barberia-[0-9a-f]{12}$/;

export default async function TodayPage() {
  const { supabase } = await requireBarber();
  const barber = await getBarber();
  const tz = barber.timezone;
  const now = new Date();
  const today = utcToZonedParts(now, tz).date;

  const [appointments, webPending, messages, waitlist, services, hours] = await Promise.all([
    loadAppointments(supabase, dayBoundsUtc(today, tz)),
    loadPendingWebBookings(supabase, now),
    loadPendingMessages(supabase, barber, now),
    loadWaitlist(supabase, barber, now),
    supabase.from("services").select("id", { count: "exact", head: true }).eq("active", true),
    supabase.from("business_hours").select("id", { count: "exact", head: true }),
  ]);

  const steps = [
    { done: (services.count ?? 0) > 0, label: "Crea al menos un servicio activo", href: "/app/servicios" },
    { done: (hours.count ?? 0) > 0, label: "Define tus horarios de atención", href: "/app/horarios" },
    { done: !PROVISIONAL_SLUG.test(barber.slug), label: "Personaliza tu link de reservas", href: "/app/negocio" },
    { done: Boolean(barber.whatsapp_phone), label: "Agrega tu WhatsApp", href: "/app/negocio" },
  ];
  const pending = steps.filter((step) => !step.done).length;

  const active = appointments.filter((a) => a.status === "pendiente" || a.status === "confirmada" || a.status === "completada");
  const completed = appointments.filter((a) => a.status === "completada");
  const earned = completed.reduce((sum, a) => sum + (a.price_charged ?? 0), 0);
  const expected = active.reduce((sum, a) => sum + (a.price_charged ?? 0), 0);
  const next = active.find((a) => a.status !== "completada" && new Date(a.starts_at) >= new Date(now.getTime() - 15 * 60_000));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[15px] text-arena first-letter:uppercase">{formatLocalDate(today)}</p>
          <h1 className="text-[34px] leading-tight font-semibold text-marfil">Hola, {barber.full_name.split(" ")[0] || "barbero"}</h1>
        </div>
        <Link href={`/app/agenda/nueva?fecha=${today}`} className={buttonVariants({ className: "h-11 px-4 font-semibold" })}>
          <PlusIcon /> Cita
        </Link>
      </div>

      {pending > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Configura tu barbería</CardTitle>
            <CardDescription>{`Te ${pending === 1 ? "falta 1 paso" : `faltan ${pending} pasos`} para poder recibir reservas.`}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col divide-y">
              {steps.map((step) => (
                <li key={step.label}>
                  <Link href={step.href} className="flex items-center gap-3 py-3 text-sm hover:underline">
                    {step.done ? (
                      <CheckCircle2Icon className="size-5 shrink-0 text-primary" aria-label="Listo" />
                    ) : (
                      <CircleIcon className="size-5 shrink-0 text-muted-foreground" aria-label="Pendiente" />
                    )}
                    <span className={step.done ? "text-muted-foreground line-through" : ""}>{step.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Citas hoy", value: String(active.length) },
          { label: "Completadas", value: `${completed.length}/${active.length}` },
          { label: "Facturado", value: formatCLP(earned), hint: `de ${formatCLP(expected)}` },
        ].map((stat) => (
          <Card key={stat.label} size="sm">
            <CardContent>
              <p className="text-xs text-muted-foreground">{stat.label}</p>
              <p className="mt-1 truncate text-lg font-semibold">{stat.value}</p>
              {stat.hint && <p className="truncate text-xs text-muted-foreground">{stat.hint}</p>}
            </CardContent>
          </Card>
        ))}
      </div>

      {webPending.length > 0 && (
        <section>
          <h2 className="eyebrow mb-2">Por confirmar ({webPending.length})</h2>
          <p className="mb-2 text-sm text-muted-foreground">
            Reservas y cambios de hora que tus clientes hicieron desde su link. Ábrelas para confirmarlas o escribirles.
          </p>
          <div className="flex flex-col gap-2">
            {webPending.map((appointment) => (
              <AppointmentCard key={appointment.id} appointment={appointment} timeZone={tz} showDate />
            ))}
          </div>
        </section>
      )}

      <PendingMessagesSection
        messages={messages}
        waitlist={waitlist}
        timeZone={tz}
        businessName={displayName(barber)}
        slug={barber.slug}
        reviewUrl={barber.review_url}
      />

      {next && (
        <section>
          <h2 className="eyebrow mb-3">Próxima cita · {formatTime(next.starts_at, tz)}</h2>
          <AppointmentCard appointment={next} timeZone={tz} />
        </section>
      )}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="eyebrow">Citas de hoy</h2>
          <Link href="/app/agenda?vista=semana" className="inline-flex min-h-11 items-center text-sm text-arena hover:text-dorado">
            Ver semana
          </Link>
        </div>
        {appointments.length === 0 ? (
          <p className="rounded-xl border border-dashed border-linea py-8 text-center text-sm text-arena">Sin citas para hoy.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {appointments.map((appointment) => (
              <AppointmentCard key={appointment.id} appointment={appointment} timeZone={tz} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
