import type { Metadata } from "next";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { REQUEST_CHANNELS, REQUEST_KINDS, type RequestChannel, type RequestKind, responseDueDate } from "@/lib/privacy";
import { formatLocalDate, utcToZonedParts } from "@/lib/time";

import { PageHeader } from "../page-header";
import { AnonymizeInactiveButton, ResolveRequest, SignOutEverywhereButton } from "./privacy-buttons";
import { PrivacySettingsForm } from "./privacy-settings-form";
import { RequestForm } from "./request-form";

export const metadata: Metadata = { title: "Privacidad · JB Barbería" };

const shortDate = (date: string) => formatLocalDate(date, { day: "numeric", month: "short", year: "numeric" });

// Acuerdos de tratamiento de datos (DPA) de cada proveedor, verificados el 2026-10-22.
const PROVIDERS = [
  { name: "Supabase", role: "Base de datos (servidores en Brasil)", url: "https://supabase.com/legal/dpa", how: "Incluido al aceptar sus términos de servicio." },
  { name: "Vercel", role: "Alojamiento de la página (EE.UU.)", url: "https://vercel.com/legal/dpa", how: "Solo cubre los planes Pro y Enterprise: usa Pro al publicar." },
  { name: "Cloudflare", role: "Verificación anti-robots (EE.UU.)", url: "https://www.cloudflare.com/cloudflare-customer-dpa/", how: "Forma parte de su acuerdo de suscripción." },
];

const BREACH_STEPS = [
  "Contén: cambia tu contraseña y cierra sesión en todos los dispositivos (botón de abajo). Si crees que se filtró una clave del sistema, avisa a quien te da soporte técnico para cambiarla.",
  "Evalúa: qué datos (nombres, teléfonos, notas, fotos), de cuántos clientes y desde cuándo.",
  "Avisa a la Agencia de Protección de Datos Personales sin demora y por el medio más rápido disponible.",
  "Si puede afectar a tus clientes (por ejemplo, se filtraron sus teléfonos), avísales también, con qué pasó y qué deben hacer.",
  "Anota con fecha qué pasó, qué hiciste y a quién avisaste: es tu respaldo ante la Agencia.",
];

export default async function PrivacyPage() {
  const { supabase } = await requireBarber();
  const barber = await getBarber();
  const today = utcToZonedParts(new Date(), barber.timezone).date;

  const [requests, pastRetention] = await Promise.all([
    supabase
      .from("privacy_requests")
      .select("id, kind, channel, received_on, status, resolved_on, notes, clients(id, full_name)")
      .order("received_on", { ascending: false })
      .limit(50),
    supabase.rpc("clients_past_retention"),
  ]);
  if (requests.error || pastRetention.error) throw new Error("No se pudo cargar la privacidad.");
  const pending = requests.data.filter((request) => request.status === "pendiente");
  const closed = requests.data.filter((request) => request.status !== "pendiente");

  return (
    <>
      <PageHeader
        back={{ href: "/app/ajustes", label: "Ajustes" }}
        title="Privacidad"
        description="Lo que pide la ley de datos personales (Ley 21.719) para tus clientes."
      />
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Tu configuración</CardTitle>
            <CardDescription>
              Se muestra en tu{" "}
              <Link href={`/reservar/${barber.slug}/privacidad`} target="_blank" className="underline underline-offset-2">
                aviso de privacidad
              </Link>
              .
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PrivacySettingsForm
              defaultValues={{ privacyEmail: barber.privacy_email ?? "", retentionYears: barber.retention_years }}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Solicitudes de tus clientes{pending.length > 0 && ` (${pending.length} pendiente${pending.length === 1 ? "" : "s"})`}</CardTitle>
            <CardDescription>
              Anota cada pedido sobre sus datos y cómo lo resolviste: es tu prueba de que cumples. Tienes 30 días corridos para
              responder. Para actuar sobre un cliente (exportar, anonimizar, bloquear), abre su ficha.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {pending.map((request) => {
              const due = responseDueDate(request.received_on);
              return (
                <div key={request.id} className="flex flex-col gap-2 rounded-xl border p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium">{REQUEST_KINDS[request.kind as RequestKind]}</p>
                    <Badge variant={due < today ? "destructive" : "secondary"}>{due < today ? "Vencida" : `Vence ${shortDate(due)}`}</Badge>
                  </div>
                  <p className="text-muted-foreground">
                    {request.clients ? (
                      <Link href={`/app/clientes/${request.clients.id}`} className="underline underline-offset-2">
                        {request.clients.full_name}
                      </Link>
                    ) : (
                      "Sin cliente asociado"
                    )}
                    {` · ${REQUEST_CHANNELS[request.channel as RequestChannel]} · llegó el ${shortDate(request.received_on)}`}
                  </p>
                  {request.notes && <p className="text-muted-foreground">{request.notes}</p>}
                  <ResolveRequest id={request.id} />
                </div>
              );
            })}
            <details className="rounded-xl border p-3">
              <summary className="cursor-pointer text-sm font-medium">Registrar una solicitud sin cliente asociado</summary>
              <div className="mt-3">
                <RequestForm today={today} />
              </div>
            </details>
            {closed.length > 0 && (
              <details>
                <summary className="cursor-pointer text-sm text-muted-foreground">Historial ({closed.length})</summary>
                <ul className="mt-2 flex flex-col divide-y text-sm">
                  {closed.map((request) => (
                    <li key={request.id} className="py-2">
                      <p>
                        {REQUEST_KINDS[request.kind as RequestKind].split(":")[0]} · {request.status} el {request.resolved_on && shortDate(request.resolved_on)}
                      </p>
                      <p className="text-muted-foreground">
                        {request.clients?.full_name ?? "Sin cliente"} · llegó el {shortDate(request.received_on)}
                        {request.notes && ` · ${request.notes}`}
                      </p>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Plazo de conservación</CardTitle>
            <CardDescription>
              {pastRetention.data.length === 0
                ? `Ningún cliente lleva más de ${barber.retention_years} años sin contacto. Los que superen el plazo se anonimizan solos el día 1 de cada mes.`
                : `${pastRetention.data.length} cliente${pastRetention.data.length === 1 ? " lleva" : "s llevan"} más de ${barber.retention_years} años sin contacto. Se anonimizarán solos el día 1 del próximo mes, o puedes hacerlo ahora: sus citas se conservan para tus estadísticas.`}
            </CardDescription>
          </CardHeader>
          {pastRetention.data.length > 0 && (
            <CardContent className="flex flex-col gap-3">
              <ul className="flex flex-col divide-y text-sm">
                {pastRetention.data.slice(0, 10).map((row) => (
                  <li key={row.client_id} className="flex justify-between gap-2 py-2">
                    <span className="truncate">{row.full_name}</span>
                    <span className="shrink-0 text-muted-foreground">último contacto {shortDate(row.last_contact)}</span>
                  </li>
                ))}
              </ul>
              {pastRetention.data.length > 10 && <p className="text-sm text-muted-foreground">y {pastRetention.data.length - 10} más.</p>}
              <AnonymizeInactiveButton count={pastRetention.data.length} years={barber.retention_years} />
            </CardContent>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Si hay una filtración de datos</CardTitle>
            <CardDescription>Por ejemplo: alguien entró a tu cuenta, perdiste el celular con la sesión abierta o viste datos donde no debían estar.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
              {BREACH_STEPS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <SignOutEverywhereButton />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Acuerdos con tus proveedores</CardTitle>
            <CardDescription>
              Tus datos pasan por estos servicios, que los procesan por encargo tuyo. Sus acuerdos de tratamiento incluyen cláusulas
              para transferencias fuera de Chile.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col divide-y text-sm">
              {PROVIDERS.map((provider) => (
                <li key={provider.name} className="py-2">
                  <a href={provider.url} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">
                    {provider.name}
                  </a>
                  <span className="text-muted-foreground"> · {provider.role}</span>
                  <p className="text-muted-foreground">{provider.how}</p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
