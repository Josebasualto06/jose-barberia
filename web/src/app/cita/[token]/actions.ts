"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { type ActionResult, serverError } from "@/lib/action-result";
import { createAdminClient } from "@/lib/supabase/admin";

const NOT_CANCELLED: Record<string, string> = {
  ya_cancelada: "Esta hora ya estaba cancelada.",
  no_cancelable: "Esta hora ya no se puede cancelar.",
  fuera_de_plazo: "Ya pasó el plazo para cancelar online. Escríbele directo al negocio.",
  no_encontrada: "No encontramos esta hora.",
};

/** Oposición a promociones (art. 8): un clic, gratis y siempre disponible desde el link. */
export async function stopPromotionsAction(token: unknown): Promise<ActionResult> {
  const parsed = z.uuid().safeParse(token);
  if (!parsed.success) return { ok: false, error: "Link no válido." };

  const { error } = await createAdminClient().rpc("revoke_marketing_by_token", { p_token: parsed.data });
  if (error) return serverError("cita:promociones", error);

  // Sin revalidatePath: re-renderizar quitaría el botón junto con su mensaje de confirmación.
  return { ok: true, message: "Listo: ya no recibirás promociones." };
}

/** El token (UUID aleatorio) es la credencial: quien tiene el link puede cancelar. */
export async function cancelPublicAppointmentAction(token: unknown): Promise<ActionResult> {
  const parsed = z.uuid().safeParse(token);
  if (!parsed.success) return { ok: false, error: "Link no válido." };

  const { data, error } = await createAdminClient().rpc("cancel_public_appointment", { p_token: parsed.data });
  if (error) return serverError("cita:cancelar", error);

  revalidatePath(`/cita/${parsed.data}`);
  if (data === "cancelada") return { ok: true, message: "Tu hora quedó cancelada." };
  return { ok: false, error: NOT_CANCELLED[data] ?? "No se pudo cancelar." };
}
