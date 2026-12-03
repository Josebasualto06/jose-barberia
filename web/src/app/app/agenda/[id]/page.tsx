import { MessageCircleIcon, TriangleAlertIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AppointmentStatus } from "@/lib/appointments";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { loadNoShowScore } from "@/lib/ml";
import { noShowRisk } from "@/lib/ml-forecast";
import { formatCLP, formatThousands } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { formatDateTime, utcToZonedParts } from "@/lib/time";
import { cn } from "@/lib/utils";
import { confirmationMessage, reminderMessage, whatsappLink } from "@/lib/whatsapp";

import { PageHeader } from "../../page-header";
import { StatusBadge } from "../status-badge";
import { DetailsForm } from "./details-form";
import { RescheduleForm } from "./reschedule-form";
import { StatusActions } from "./status-actions";

export const metadata: Metadata = { title: "Cita · JB Barbería" };

export default async function AppointmentPage(props: PageProps<"/app/agenda/[id]">) {
  const { id } = await props.params;
  if (!z.uuid().safeParse(id).success) notFound();

  const { supabase } = await requireBarber();
  const barber = await getBarber();
  const tz = barber.timezone;

  const [appointmentResult, servicesResult, score] = await Promise.all([
    supabase
      .from("appointments")
      .select("*, clients(id, full_name, phone_e164), services(id, name, duration_minutes)")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("services").select("id, name, active").order("name"),
    barber.ml_enabled ? loadNoShowScore(supabase, id) : null,
  ]);
  if (appointmentResult.error || servicesResult.error) throw new Error("No se pudo cargar la cita.");
  const appointment = appointmentResult.data;
  if (!appointment) notFound();
  const upcoming = ["pendiente", "confirmada"].includes(appointment.status) && new Date(appointment.starts_at) > new Date();
  const risk = score && upcoming ? noShowRisk(score.probability, score.baseRate) : null;

  const local = utcToZonedParts(appointment.starts_at, tz);
  const when = formatDateTime(appointment.starts_at, tz);
  const client = appointment.clients;
  const serviceName = appointment.services?.name ?? "Servicio";
  const messageData = {
    clientName: client?.full_name.split(" ")[0] ?? "",
    businessName: barber.business_name || "la barbería",
    serviceName,
    when,
  };
  // Servicios activos + el actual aunque esté inactivo (para no perderlo al reagendar).
  const services = servicesResult.data.filter((service) => service.active || service.id === appointment.service_id);

  return (
    <>
      <PageHeader back={{ href: `/app/agenda?fecha=${local.date}`, label: "Agenda" }} title={client?.full_name ?? "Cita"} description={`${serviceName} · ${when}`} />
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>Estado</CardTitle>
            <StatusBadge status={appointment.status} />
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <StatusActions id={appointment.id} status={appointment.status as AppointmentStatus} />
            <p className="text-sm text-muted-foreground">
              {appointment.price_charged !== null && `${formatCLP(appointment.price_charged)} · `}
              {appointment.source === "public" ? "Reservada desde la web" : "Agendada por ti"}
            </p>
            {risk && (
              <div className={cn("flex gap-2 text-sm", risk.high ? "font-medium" : "text-muted-foreground")}>
                {risk.high && <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-[#d03b3b]" aria-hidden />}
                <p>
                  Riesgo de que no llegue: {risk.percent}%{risk.basePercent !== null && ` (tus citas: ${risk.basePercent}%)`}.
                  {risk.high && " Más alto que lo normal: confírmala por WhatsApp."}
                  <span className="block text-xs font-normal text-muted-foreground">
                    Estimación de las predicciones (beta); no la uses para negarle la hora.
                  </span>
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {client && (
          <Card>
            <CardHeader>
              <CardTitle>Cliente</CardTitle>
              <CardDescription>
                <Link href={`/app/clientes/${client.id}`} className="underline underline-offset-4">
                  {client.full_name}
                </Link>{" "}
                · {formatPhone(client.phone_e164)}
              </CardDescription>
            </CardHeader>
            {client.phone_e164 && (
            <CardContent className="flex flex-wrap gap-2">
              <a
                href={whatsappLink(client.phone_e164, confirmationMessage(messageData))}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: "outline", className: "h-10" })}
              >
                <MessageCircleIcon /> Confirmar por WhatsApp
              </a>
              <a
                href={whatsappLink(client.phone_e164, reminderMessage(messageData))}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: "outline", className: "h-10" })}
              >
                <MessageCircleIcon /> Recordar
              </a>
            </CardContent>
            )}
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Reagendar</CardTitle>
          </CardHeader>
          <CardContent>
            <RescheduleForm
              id={appointment.id}
              today={utcToZonedParts(new Date(), tz).date}
              services={services.map((service) => ({ id: service.id, name: service.name }))}
              defaultValues={{ serviceId: appointment.service_id, date: local.date, time: local.time }}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Detalles</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailsForm
              id={appointment.id}
              date={local.date}
              defaultValues={{
                notes: appointment.notes ?? "",
                price: appointment.price_charged !== null ? formatThousands(appointment.price_charged) : "",
              }}
            />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
