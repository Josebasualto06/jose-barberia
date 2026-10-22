"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { type ActionResult, invalidInput, serverError } from "@/lib/action-result";
import { anonymizeClient } from "@/lib/anonymize";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { utcToZonedParts } from "@/lib/time";
import { privacyRequestSchema, privacySettingsSchema, resolveRequestSchema } from "@/lib/validation/privacy";

export async function updatePrivacySettingsAction(input: unknown): Promise<ActionResult> {
  const { supabase, barberId } = await requireBarber();
  const parsed = privacySettingsSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const { error } = await supabase
    .from("barbers")
    .update({ privacy_email: parsed.data.privacyEmail, retention_years: parsed.data.retentionYears })
    .eq("id", barberId);
  if (error) return serverError("privacidad:ajustes", error);

  revalidatePath("/app", "layout");
  return { ok: true, message: "Privacidad guardada." };
}

export async function createPrivacyRequestAction(input: unknown): Promise<ActionResult> {
  const { supabase, barberId } = await requireBarber();
  const parsed = privacyRequestSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const request = parsed.data;

  const today = utcToZonedParts(new Date(), (await getBarber()).timezone).date;
  if (request.receivedOn > today) return { ok: false, error: "La fecha no puede ser futura.", fieldErrors: { receivedOn: ["No puede ser futura."] } };

  const { error } = await supabase.from("privacy_requests").insert({
    barber_id: barberId,
    client_id: request.clientId,
    kind: request.kind,
    channel: request.channel,
    received_on: request.receivedOn,
    notes: request.notes || null,
  });
  if (error?.code === "23503") return { ok: false, error: "Ese cliente ya no existe." };
  if (error) return serverError("privacidad:solicitud", error);

  revalidatePath("/app", "layout");
  return { ok: true, message: "Solicitud registrada." };
}

export async function resolvePrivacyRequestAction(input: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsed = resolveRequestSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const today = utcToZonedParts(new Date(), (await getBarber()).timezone).date;
  const { data, error } = await supabase
    .from("privacy_requests")
    .update({ status: parsed.data.status, resolved_on: today, notes: parsed.data.notes || null })
    .eq("id", parsed.data.id)
    .eq("status", "pendiente")
    .select("id");
  if (error) return serverError("privacidad:resolver", error);
  if (data.length === 0) return { ok: false, error: "Esa solicitud ya estaba cerrada." };

  revalidatePath("/app/privacidad");
  return { ok: true, message: parsed.data.status === "resuelta" ? "Solicitud resuelta." : "Solicitud rechazada." };
}

/** Plazo de conservación: anonimiza a todos los que superan el plazo, uno por uno (fotos incluidas). */
export async function anonymizeInactiveClientsAction(): Promise<ActionResult> {
  const { supabase, barberId } = await requireBarber();
  const { data, error } = await supabase.rpc("clients_past_retention");
  if (error) return serverError("privacidad:conservacion", error);
  if (data.length === 0) return { ok: true, message: "No hay clientes que superen el plazo." };

  let done = 0;
  const skipped: string[] = [];
  for (const row of data) {
    const result = await anonymizeClient(supabase, barberId, row.client_id);
    if (result.ok) done++;
    else skipped.push(row.full_name);
  }

  revalidatePath("/app", "layout");
  if (skipped.length > 0) {
    return { ok: true, warning: `Se anonimizaron ${done}. No se pudo con: ${skipped.join(", ")} (revisa si tienen horas por venir).` };
  }
  return { ok: true, message: `Se anonimizaron ${done} cliente${done === 1 ? "" : "s"}.` };
}

/** Ante una sospecha de filtración: invalida la sesión en todos los dispositivos. */
export async function signOutEverywhereAction(): Promise<void> {
  const { supabase } = await requireBarber();
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login");
}
