import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { statusLabel, summarizeVisits } from "@/lib/appointments";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { signedPhotoUrls } from "@/lib/client-photos";
import { formatCLP } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { formatDateTime, utcToZonedParts } from "@/lib/time";

import { PageHeader } from "../../page-header";
import { RequestForm } from "../../privacidad/request-form";
import { ClientForm } from "../client-form";
import { ClientPrivacyActions, RetryPhotoCleanup } from "./client-privacy-actions";
import { PhotoUploader } from "./photo-uploader";

export const metadata: Metadata = { title: "Cliente · JB.Barber" };

const HISTORY_LIMIT = 20;

type HistoryRow = { id: string; starts_at: string; status: string; price_charged: number | null; services: { name: string } | null };

function VisitStats({ appointments, timezone }: { appointments: HistoryRow[]; timezone: string }) {
  const summary = summarizeVisits(appointments);
  const stats = [
    { label: "Visitas", value: String(summary.visits) },
    { label: "Gastado", value: formatCLP(summary.totalSpent) },
    { label: "Última visita", value: summary.lastVisit ? formatDateTime(summary.lastVisit, timezone) : "—" },
    { label: "No asistió", value: String(summary.noShows) },
  ];
  return (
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
  );
}

function History({ appointments, timezone }: { appointments: HistoryRow[]; timezone: string }) {
  return (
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
  );
}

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

  if (client.anonymized_at || !client.phone_e164) {
    return (
      <>
        <PageHeader
          back={{ href: "/app/clientes", label: "Clientes" }}
          title="Cliente anonimizado"
          description={`Sus datos personales se borraron el ${client.anonymized_at ? formatDateTime(client.anonymized_at, timezone) : "—"}. Sus citas se conservan para tus estadísticas.`}
        />
        <div className="flex flex-col gap-4">
          <VisitStats appointments={appointments} timezone={timezone} />
          <History appointments={appointments} timezone={timezone} />
          <RetryPhotoCleanup clientId={client.id} />
        </div>
      </>
    );
  }

  const photoUrl = client.photo_path
    ? (await signedPhotoUrls(supabase, [client.photo_path])).get(client.photo_path)
    : undefined;
  const today = utcToZonedParts(new Date(), timezone).date;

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
        {client.blocked_at && (
          <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
            Bloqueado desde el {formatDateTime(client.blocked_at, timezone)} por una solicitud de privacidad: no aparece en
            listas para contactarlo. Desbloquéalo cuando la resuelvas.
          </p>
        )}
        <PhotoUploader clientId={client.id} name={client.full_name} url={photoUrl} />

        <VisitStats appointments={appointments} timezone={timezone} />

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

        <History appointments={appointments} timezone={timezone} />

        <Card>
          <CardHeader>
            <CardTitle>Privacidad</CardTitle>
            <CardDescription>
              {client.privacy_accepted_at
                ? `Aceptó el aviso de privacidad el ${formatDateTime(client.privacy_accepted_at, timezone)}.`
                : "Registrado manualmente por ti (sin reserva online)."}
              {client.marketing_consent && client.marketing_consent_at
                ? ` Autorizó promociones el ${formatDateTime(client.marketing_consent_at, timezone)}.`
                : " No recibe promociones."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <ClientPrivacyActions
              clientId={client.id}
              name={client.full_name}
              blocked={Boolean(client.blocked_at)}
              hasAppointments={appointments.length > 0}
            />
            <details className="rounded-xl border p-3">
              <summary className="cursor-pointer text-sm font-medium">Registrar una solicitud de este cliente</summary>
              <div className="mt-3">
                <RequestForm today={today} clientId={client.id} />
              </div>
            </details>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
