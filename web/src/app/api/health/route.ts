import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Para un monitor externo (p. ej. UptimeRobot): 200 si la app responde y llega a
 * la base de datos, 503 si no. No devuelve datos: es pública.
 */
export async function GET() {
  const { error } = await createAdminClient().from("barbers").select("id", { head: true }).limit(1);
  if (error) {
    console.error(`[health] BD sin respuesta: code=${error.code ?? "?"} message=${error.message}`);
    return Response.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
