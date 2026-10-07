import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { statusLabel, summarizeVisits } from "@/lib/appointments";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { signedPhotoUrls } from "@/lib/client-photos";
import { formatCLP } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { formatDateTime } from "@/lib/time";

import { PageHeader } from "../../page-header";
import { ClientForm } from "../client-form";
import { DeleteClientButton } from "./delete-client-button";
import { PhotoUploader } from "./photo-uploader";

export const metadata: Metadata = { title: "Cliente · JB Barbería" };

const HISTORY_LIMIT = 20;

export default async function ClientDetailPage(props: PageProps<"/app/clientes/[id]">) {
  const { id } = await props.params;
  if (!z.uuid().safeParse(id).success) notFound();

  const { supabase } = await requireBarber();
  const { timezone } = await getBarber();

  const [clientResult, appointmentsResult] = await Promise.all([
    supabase.from("clients").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("appointments")
      .select("id, starts_at, status, price_charged, services(name)")
      .eq("client_id", id)
      .order("starts_at", { ascending: false }),
  ]);
  if (clientResult.error || appointmentsResult.error) throw new Error("No se pudo cargar el cliente.");
  const client = clientResult.data;
  if (!client) notFound();

  const appointments = appointmentsResult.data;
  const summary = summarizeVisits(appointments);
  const photoUrl = client.photo_path
    ? (await signedPhotoUrls(supabase, [client.photo_path])).get(client.photo_path)
    : undefined;

  const stats = [
    { label: "Visitas", value: String(summary.visits) },
    { label: "Gastado", value: formatCLP(summary.totalSpent) },
    { label: "Última visita", value: summary.lastVisit ? formatDateTime(summary.lastVisit, timezone) : "—" },
    { label: "No asistió", value: String(summary.noShows) },
  ];

  return (
    <>
      <PageHeader
        back={{ href: "/app/clientes", label: "Clientes" }}
        title={client.full_name}
        description={formatPhone(client.phone_e164)}
        action={
          <Link href={`/app/agenda/nueva?cliente=${client.id}`} className={buttonVariants({ className: "h-10" })}>
            Agendar cita
          </Link>
        }
      />
      <div className="flex flex-col gap-4">
        <PhotoUploader clientId={client.id} name={client.full_name} url={photoUrl} />

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map((stat) => (
            <Card key={stat.label} size="sm">
              <CardContent>
                <p className="text-xs text-muted-foreground">{stat.label}</p>
                <p className="mt-1 truncate font-semibold">{stat.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Datos</CardTitle>
          </CardHeader>
          <CardContent>
            <ClientForm
              id={client.id}
              defaultValues={{
                fullName: client.full_name,
                phone: client.phone_e164,
                notes: client.notes ?? "",
                isFavorite: client.is_favorite,
                marketingConsent: client.marketing_consent,
              }}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Historial</CardTitle>
            <CardDescription>
              {appointments.length === 0 ? "Sin citas todavía." : `Últimas ${Math.min(appointments.length, HISTORY_LIMIT)} citas.`}
            </CardDescription>
          </CardHeader>
          {appointments.length > 0 && (
            <CardContent>
              <ul className="flex flex-col divide-y">
                {appointments.slice(0, HISTORY_LIMIT).map((appointment) => (
                  <li key={appointment.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      <Link href={`/app/agenda/${appointment.id}`} className="truncate font-medium hover:underline">
                        {appointment.services?.name ?? "Servicio"}
                      </Link>
                      <p className="text-muted-foreground">{formatDateTime(appointment.starts_at, timezone)}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {appointment.price_charged !== null && <span>{formatCLP(appointment.price_charged)}</span>}
                      <Badge variant="secondary">{statusLabel(appointment.status)}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Privacidad</CardTitle>
            <CardDescription>
              {client.privacy_accepted_at
                ? `Aceptó el aviso de privacidad el ${formatDateTime(client.privacy_accepted_at, timezone)}.`
                : "Registrado manualmente por ti (sin reserva online)."}
              {client.marketing_consent && client.marketing_consent_at
                ? ` Autorizó promociones el ${formatDateTime(client.marketing_consent_at, timezone)}.`
                : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DeleteClientButton clientId={client.id} name={client.full_name} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
