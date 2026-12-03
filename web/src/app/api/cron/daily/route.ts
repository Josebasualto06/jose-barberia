import { isAuthorizedCron, unauthorized } from "@/lib/cron";
import { createAdminClient } from "@/lib/supabase/admin";

/** Diario: borra lo que el aviso de privacidad promete no guardar más de 24 h. */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"))) return unauthorized();

  const { data, error } = await createAdminClient().rpc("purge_expired_data");
  if (error) {
    console.error(`[cron:daily] code=${error.code ?? "?"} message=${error.message}`);
    return Response.json({ ok: false }, { status: 500 });
  }
  console.info(`[cron:daily] borrado ${JSON.stringify(data)}`);
  return Response.json({ ok: true, deleted: data });
}
