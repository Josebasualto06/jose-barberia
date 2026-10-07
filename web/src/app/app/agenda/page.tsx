import { CalendarOffIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { type AgendaAppointment, loadAppointments } from "@/lib/agenda";
import { dayBoundsUtc, weekdayOf } from "@/lib/availability";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { formatCLP } from "@/lib/money";
import { addDaysToDate, formatLocalDate, formatTime, utcToZonedParts } from "@/lib/time";

import { PageHeader } from "../page-header";
import { AppointmentCard } from "./appointment-card";
import { DateNav } from "./date-nav";

export const metadata: Metadata = { title: "Agenda · JB Barbería" };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const COUNTS_AS_INCOME = new Set(["pendiente", "confirmada", "completada"]);

function expectedIncome(appointments: AgendaAppointment[]): number {
  return appointments
    .filter((appointment) => COUNTS_AS_INCOME.has(appointment.status))
    .reduce((sum, appointment) => sum + (appointment.price_charged ?? 0), 0);
}

export default async function AgendaPage(props: PageProps<"/app/agenda">) {
  const { fecha, vista } = await props.searchParams;
  const { supabase } = await requireBarber();
  const { timezone } = await getBarber();

  const today = utcToZonedParts(new Date(), timezone).date;
  const date = typeof fecha === "string" && ISO_DATE.test(fecha) ? fecha : today;
  const view = vista === "semana" ? "semana" : "dia";

  if (view === "semana") {
    const monday = addDaysToDate(date, -((weekdayOf(date) + 6) % 7));
    const days = Array.from({ length: 7 }, (_, index) => addDaysToDate(monday, index));
    const range = { start: dayBoundsUtc(monday, timezone).start, end: dayBoundsUtc(days[6] ?? monday, timezone).end };
    const appointments = await loadAppointments(supabase, range);
    const byDay = new Map<string, AgendaAppointment[]>(days.map((day) => [day, []]));
    for (const appointment of appointments) byDay.get(utcToZonedParts(appointment.starts_at, timezone).date)?.push(appointment);

    return (
      <>
        <PageHeader
          title="Agenda"
          description={`Semana del ${formatLocalDate(monday, { day: "numeric", month: "long" })} · ${formatCLP(expectedIncome(appointments))} esperados`}
          action={<NewButton date={date} />}
        />
        <DateNav date={date} today={today} view="semana" previous={addDaysToDate(monday, -7)} next={addDaysToDate(monday, 7)} />
        <div className="flex flex-col gap-4">
          {days.map((day) => {
            const list = byDay.get(day) ?? [];
            // Mismo criterio que la vista de día: solo citas activas (sin canceladas ni inasistencias).
            const activeCount = list.filter((appointment) => COUNTS_AS_INCOME.has(appointment.status)).length;
            return (
              <section key={day}>
                <Link href={`/app/agenda?fecha=${day}`} className="mb-2 flex items-baseline justify-between hover:underline">
                  <h2 className={day === today ? "font-semibold text-primary" : "font-semibold"}>
                    {formatLocalDate(day, { weekday: "long", day: "numeric", month: "short" })}
                  </h2>
                  <span className="text-sm text-muted-foreground">
                    {activeCount === 0 ? "Sin citas" : `${activeCount} cita${activeCount === 1 ? "" : "s"}`}
                  </span>
                </Link>
                <div className="flex flex-col gap-2">
                  {list.map((appointment) => (
                    <AppointmentCard key={appointment.id} appointment={appointment} timeZone={timezone} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </>
    );
  }

  const range = dayBoundsUtc(date, timezone);
  const [appointments, blocks] = await Promise.all([
    loadAppointments(supabase, range),
    supabase
      .from("time_blocks")
      .select("id, starts_at, ends_at, reason")
      .lt("starts_at", range.end.toISOString())
      .gt("ends_at", range.start.toISOString())
      .order("starts_at"),
  ]);
  if (blocks.error) throw new Error("No se pudieron cargar los bloqueos.");

  type Row = { kind: "appointment"; at: string; appointment: AgendaAppointment } | { kind: "block"; at: string; reason: string | null; startsAt: string; endsAt: string };
  const rows: Row[] = [
    ...appointments.map((appointment) => ({ kind: "appointment" as const, at: appointment.starts_at, appointment })),
    ...blocks.data.map((block) => ({
      kind: "block" as const,
      at: new Date(Math.max(new Date(block.starts_at).getTime(), range.start.getTime())).toISOString(),
      reason: block.reason,
      startsAt: block.starts_at,
      endsAt: block.ends_at,
    })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  const active = appointments.filter((appointment) => COUNTS_AS_INCOME.has(appointment.status)).length;

  return (
    <>
      <PageHeader
        title={date === today ? "Hoy" : formatLocalDate(date, { weekday: "long" })}
        description={`${formatLocalDate(date, { day: "numeric", month: "long", year: "numeric" })} · ${active} cita${active === 1 ? "" : "s"} · ${formatCLP(expectedIncome(appointments))}`}
        action={<NewButton date={date} />}
      />
      <DateNav date={date} today={today} view="dia" previous={addDaysToDate(date, -1)} next={addDaysToDate(date, 1)} />
      {rows.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">No hay citas este día.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {rows.map((row) =>
            row.kind === "appointment" ? (
              <AppointmentCard key={row.appointment.id} appointment={row.appointment} timeZone={timezone} />
            ) : (
              <div key={`block-${row.startsAt}`} className="flex items-center gap-3 rounded-xl border border-dashed px-3 py-3 text-sm text-muted-foreground">
                <CalendarOffIcon className="size-4 shrink-0" aria-hidden />
                <span>
                  Bloqueado {new Date(row.startsAt) <= range.start ? "desde antes" : `desde ${formatTime(row.startsAt, timezone)}`}
                  {new Date(row.endsAt) >= range.end ? " todo el resto del día" : ` hasta ${formatTime(row.endsAt, timezone)}`}
                  {row.reason && ` · ${row.reason}`}
                </span>
              </div>
            ),
          )}
        </div>
      )}
    </>
  );
}

function NewButton({ date }: { date: string }) {
  return (
    <Link href={`/app/agenda/nueva?fecha=${date}`} className={buttonVariants({ className: "h-10" })}>
      <PlusIcon /> Cita
    </Link>
  );
}
