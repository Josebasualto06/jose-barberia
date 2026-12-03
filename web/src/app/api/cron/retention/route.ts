import { anonymizeClient } from "@/lib/anonymize";
import { isAuthorizedCron, unauthorized } from "@/lib/cron";
import { createAdminClient } from "@/lib/supabase/admin";

// Cada cliente son 3 llamadas (BD + listar y borrar fotos); con pocos cientos alcanza.
export const maxDuration = 60;

/**
 * Mensual: aplica el plazo de conservación de cada barbero (`retention_years`).
 * Igual que el botón de /app/privacidad, pero para todos: anonimiza (irreversible)
 * y borra las fotos. Los que fallan quedan para el mes siguiente o para el botón.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"))) return unauthorized();

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("clients_past_retention_all");
  if (error) {
    console.error(`[cron:conservacion] code=${error.code ?? "?"} message=${error.message}`);
    return Response.json({ ok: false }, { status: 500 });
  }

  let anonymized = 0;
  let failed = 0;
  for (const row of data) {
    const result = await anonymizeClient(admin, row.barber_id, row.client_id);
    if (result.ok && !result.warning) anonymized++;
    else failed++;
  }
  // Solo conteos: nada que identifique a los clientes en los logs.
  console.info(`[cron:conservacion] anonimizados=${anonymized} con_error=${failed}`);
  return Response.json({ ok: failed === 0, anonymized, failed });
}
