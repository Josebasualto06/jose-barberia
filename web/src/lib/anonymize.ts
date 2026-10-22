import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { ActionResult } from "@/lib/action-result";
import type { Database } from "@/lib/supabase/database.types";

const BUCKET = "client-photos";

/**
 * Supresión: primero la BD (atómico, irreversible) y después TODA la carpeta del
 * cliente en Storage, que no tiene FK y podría guardar fotos antiguas.
 * Si falla Storage los datos ya están anonimizados: se avisa y se puede reintentar.
 */
export async function anonymizeClient(supabase: SupabaseClient<Database>, barberId: string, clientId: string): Promise<ActionResult> {
  const { error } = await supabase.rpc("anonymize_client", { p_client_id: clientId });
  if (error?.message === "citas_futuras") {
    return { ok: false, error: "Tiene horas por venir: cancélalas antes de anonimizarlo." };
  }
  if (error?.message === "cliente_no_encontrado") return { ok: false, error: "El cliente ya no existe." };
  if (error) {
    console.error(`[privacidad:anonimizar] code=${error.code ?? "?"} message=${error.message}`);
    return { ok: false, error: "No se pudo anonimizar. Intenta de nuevo." };
  }

  const folder = `${barberId}/${clientId}`;
  const files = await supabase.storage.from(BUCKET).list(folder, { limit: 1000 });
  const paths = (files.data ?? []).map((file) => `${folder}/${file.name}`);
  const removed = paths.length > 0 ? await supabase.storage.from(BUCKET).remove(paths) : { error: null };
  if (files.error || removed.error) {
    console.error(`[privacidad:fotos] ${files.error?.message ?? removed.error?.message}`);
    return { ok: true, warning: "Datos anonimizados, pero no se pudo borrar la foto. Vuelve a anonimizar para reintentarlo." };
  }
  return { ok: true, message: "Cliente anonimizado." };
}
