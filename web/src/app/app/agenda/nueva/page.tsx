import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";

import { buttonVariants } from "@/components/ui/button";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { formatPhone } from "@/lib/phone";
import { utcToZonedParts } from "@/lib/time";

import { PageHeader } from "../../page-header";
import { AppointmentForm } from "./appointment-form";

export const metadata: Metadata = { title: "Nueva cita · JB Barbería" };

export default async function NewAppointmentPage(props: PageProps<"/app/agenda/nueva">) {
  const { fecha, cliente } = await props.searchParams;
  const { supabase } = await requireBarber();
  const { timezone } = await getBarber();
  const today = utcToZonedParts(new Date(), timezone).date;
  const date = typeof fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha >= today ? fecha : today;

  const clientId = typeof cliente === "string" && z.uuid().safeParse(cliente).success ? cliente : null;
  const [services, client] = await Promise.all([
    supabase.from("services").select("id, name, price, duration_minutes").eq("active", true).order("name"),
    clientId ? supabase.from("clients").select("id, full_name, phone_e164").eq("id", clientId).maybeSingle() : null,
  ]);
  if (services.error) throw new Error("No se pudieron cargar los servicios.");

  return (
    <>
      <PageHeader back={{ href: `/app/agenda?fecha=${date}`, label: "Agenda" }} title="Nueva cita" />
      {services.data.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-muted-foreground">Primero crea al menos un servicio activo.</p>
          <Link href="/app/servicios" className={buttonVariants()}>
            Ir a servicios
          </Link>
        </div>
      ) : (
        <AppointmentForm
          date={date}
          today={today}
          services={services.data.map((service) => ({
            id: service.id,
            name: service.name,
            price: service.price,
            durationMinutes: service.duration_minutes,
          }))}
          initialClient={
            client?.data ? { id: client.data.id, fullName: client.data.full_name, phone: formatPhone(client.data.phone_e164) } : null
          }
        />
      )}
    </>
  );
}
