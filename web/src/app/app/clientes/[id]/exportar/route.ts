import { z } from "zod";

import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { buildClientExport, exportFileName } from "@/lib/client-export";
import { displayName } from "@/lib/public-booking";
import { utcToZonedParts } from "@/lib/time";

/** Copia de los datos de un cliente para entregársela (derecho de acceso y portabilidad). */
export async function GET(_request: Request, { params }: RouteContext<"/app/clientes/[id]/exportar">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response("Cliente no válido", { status: 400 });

  const { supabase } = await requireBarber();
  const barber = await getBarber();
  const [client, appointments, waitlist] = await Promise.all([
    supabase.from("clients").select("*").eq("id", id).is("anonymized_at", null).maybeSingle(),
    supabase
      .from("appointments")
      .select("starts_at, status, price_charged, source, notes, services(name)")
      .eq("client_id", id)
      .order("starts_at"),
    supabase.from("waitlist_entries").select("desired_date, note, notified_at, services(name)").eq("client_id", id).order("desired_date"),
  ]);
  if (client.error || appointments.error || waitlist.error) return new Response("No se pudo exportar", { status: 500 });
  if (!client.data) return new Response("Cliente no encontrado", { status: 404 });

  const now = new Date();
  const data = buildClientExport({
    business: { name: displayName(barber), contact: barber.privacy_email ?? barber.whatsapp_phone },
    client: client.data,
    appointments: appointments.data,
    waitlist: waitlist.data,
    timeZone: barber.timezone,
    now,
  });

  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(client.data.full_name, utcToZonedParts(now, barber.timezone).date)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
