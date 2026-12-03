"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { type ActionResult, serverError } from "@/lib/action-result";
import { requireBarber } from "@/lib/auth/require-barber";

const entryId = z.uuid();

function revalidate() {
  revalidatePath("/app");
  revalidatePath("/app/espera");
}

/** Marca que se le avisó por WhatsApp (sale de "Se liberó una hora"). */
export async function markWaitlistNotifiedAction(id: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsed = entryId.safeParse(id);
  if (!parsed.success) return { ok: false, error: "Datos no válidos." };

  const { data, error } = await supabase
    .from("waitlist_entries")
    .update({ notified_at: new Date().toISOString() })
    .eq("id", parsed.data)
    .select("id");
  if (error) return serverError("espera:avisar", error);
  if (data.length === 0) return { ok: false, error: "Esa anotación ya no existe." };

  revalidate();
  return { ok: true, message: "Marcado como avisado." };
}

export async function undoWaitlistNotifiedAction(id: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsed = entryId.safeParse(id);
  if (!parsed.success) return { ok: false, error: "Datos no válidos." };

  const { error } = await supabase.from("waitlist_entries").update({ notified_at: null }).eq("id", parsed.data);
  if (error) return serverError("espera:deshacer", error);

  revalidate();
  return { ok: true, message: "Listo, vuelve a la lista." };
}

export async function deleteWaitlistEntryAction(id: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsed = entryId.safeParse(id);
  if (!parsed.success) return { ok: false, error: "Datos no válidos." };

  const { error } = await supabase.from("waitlist_entries").delete().eq("id", parsed.data);
  if (error) return serverError("espera:quitar", error);

  revalidate();
  return { ok: true, message: "Quitado de la lista de espera." };
}
