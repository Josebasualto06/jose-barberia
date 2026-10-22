"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { type ActionResult, invalidInput, serverError } from "@/lib/action-result";
import { anonymizeClient } from "@/lib/anonymize";
import { requireBarber } from "@/lib/auth/require-barber";
import { detectImageType, MAX_PHOTO_BYTES } from "@/lib/image";
import { clientSchema } from "@/lib/validation/client";

const BUCKET = "client-photos";
const clientId = z.uuid();

export type ClientActionResult = ActionResult | { ok: false; error: string; fieldErrors?: Partial<Record<string, string[]>>; existingClientId: string };

async function duplicatePhoneResult(phone: string): Promise<ClientActionResult> {
  const { supabase } = await requireBarber();
  const { data } = await supabase.from("clients").select("id, full_name").eq("phone_e164", phone).maybeSingle();
  const message = data ? `Ya existe un cliente con ese teléfono: ${data.full_name}.` : "Ya existe un cliente con ese teléfono.";
  return data
    ? { ok: false, error: message, fieldErrors: { phone: [message] }, existingClientId: data.id }
    : { ok: false, error: message, fieldErrors: { phone: [message] } };
}

export async function createClientAction(input: unknown): Promise<ClientActionResult> {
  const { supabase, barberId } = await requireBarber();
  const parsed = clientSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const client = parsed.data;

  const { data, error } = await supabase
    .from("clients")
    .insert({
      barber_id: barberId,
      full_name: client.fullName,
      phone_e164: client.phone,
      notes: client.notes || null,
      is_favorite: client.isFavorite,
      marketing_consent: client.marketingConsent,
      marketing_consent_at: client.marketingConsent ? new Date().toISOString() : null,
    })
    .select("id")
    .single();

  if (error?.code === "23505") return duplicatePhoneResult(client.phone);
  if (error) return serverError("clientes:create", error);

  revalidatePath("/app/clientes");
  redirect(`/app/clientes/${data.id}`);
}

export async function updateClientAction(id: unknown, input: unknown): Promise<ClientActionResult> {
  const { supabase } = await requireBarber();
  const parsedId = clientId.safeParse(id);
  const parsed = clientSchema.safeParse(input);
  if (!parsedId.success) return { ok: false, error: "Cliente no válido." };
  if (!parsed.success) return invalidInput(parsed.error);
  const client = parsed.data;

  const current = await supabase
    .from("clients")
    .select("marketing_consent, marketing_consent_at")
    .eq("id", parsedId.data)
    .maybeSingle();
  if (current.error) return serverError("clientes:update:read", current.error);
  if (!current.data) return { ok: false, error: "El cliente ya no existe." };

  // Se registra CUÁNDO se dio el consentimiento (Ley 19.628); se conserva si ya existía.
  const consentAt = client.marketingConsent
    ? (current.data.marketing_consent_at ?? new Date().toISOString())
    : null;

  const { error } = await supabase
    .from("clients")
    .update({
      full_name: client.fullName,
      phone_e164: client.phone,
      notes: client.notes || null,
      is_favorite: client.isFavorite,
      marketing_consent: client.marketingConsent,
      marketing_consent_at: consentAt,
    })
    .eq("id", parsedId.data);

  if (error?.code === "23505") return duplicatePhoneResult(client.phone);
  if (error) return serverError("clientes:update", error);

  revalidatePath("/app/clientes", "layout");
  return { ok: true, message: "Cliente actualizado." };
}

export async function deleteClientAction(id: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsedId = clientId.safeParse(id);
  if (!parsedId.success) return { ok: false, error: "Cliente no válido." };

  const { data, error } = await supabase.from("clients").delete().eq("id", parsedId.data).select("photo_path");
  if (error?.code === "23503") {
    return { ok: false, error: "Este cliente tiene citas en su historial; no se puede eliminar para no alterar tus estadísticas." };
  }
  if (error) return serverError("clientes:delete", error);
  if (data.length === 0) return { ok: false, error: "El cliente ya no existe." };

  const photoPath = data[0]?.photo_path;
  if (photoPath) await supabase.storage.from(BUCKET).remove([photoPath]);

  revalidatePath("/app/clientes");
  redirect("/app/clientes");
}

export async function uploadClientPhotoAction(id: unknown, formData: FormData): Promise<ActionResult> {
  const { supabase, barberId } = await requireBarber();
  const parsedId = clientId.safeParse(id);
  if (!parsedId.success) return { ok: false, error: "Cliente no válido." };

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Selecciona una foto." };
  if (file.size > MAX_PHOTO_BYTES) return { ok: false, error: "La foto es demasiado grande." };

  // Tipo REAL por los primeros bytes; el nombre y el Content-Type del navegador no se usan.
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = detectImageType(bytes);
  if (!kind) return { ok: false, error: "El archivo no es una imagen JPG, PNG o WEBP válida." };

  const current = await supabase.from("clients").select("photo_path").eq("id", parsedId.data).maybeSingle();
  if (current.error) return serverError("clientes:photo:read", current.error);
  if (!current.data) return { ok: false, error: "El cliente ya no existe." };

  // Ruta nueva en cada subida: evita que el navegador muestre la foto anterior en caché.
  const path = `${barberId}/${parsedId.data}/${crypto.randomUUID()}.${kind.ext}`;
  const upload = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: kind.mime, upsert: false });
  if (upload.error) return serverError("clientes:photo:upload", { message: upload.error.message });

  const { error } = await supabase.from("clients").update({ photo_path: path }).eq("id", parsedId.data);
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    return serverError("clientes:photo:update", error);
  }
  if (current.data.photo_path) await supabase.storage.from(BUCKET).remove([current.data.photo_path]);

  revalidatePath("/app/clientes", "layout");
  return { ok: true, message: "Foto actualizada." };
}

export async function removeClientPhotoAction(id: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsedId = clientId.safeParse(id);
  if (!parsedId.success) return { ok: false, error: "Cliente no válido." };

  const current = await supabase.from("clients").select("photo_path").eq("id", parsedId.data).maybeSingle();
  if (current.error) return serverError("clientes:photo:read", current.error);
  if (!current.data?.photo_path) return { ok: true, message: "El cliente no tenía foto." };

  const { error } = await supabase.from("clients").update({ photo_path: null }).eq("id", parsedId.data);
  if (error) return serverError("clientes:photo:remove", error);
  await supabase.storage.from(BUCKET).remove([current.data.photo_path]);

  revalidatePath("/app/clientes", "layout");
  return { ok: true, message: "Foto eliminada." };
}

export async function anonymizeClientAction(id: unknown): Promise<ActionResult> {
  const { supabase, barberId } = await requireBarber();
  const parsedId = clientId.safeParse(id);
  if (!parsedId.success) return { ok: false, error: "Cliente no válido." };

  const result = await anonymizeClient(supabase, barberId, parsedId.data);
  revalidatePath("/app", "layout");
  return result;
}

/** Bloqueo (art. 8 ter): suspende el uso de sus datos mientras se resuelve su solicitud. */
export async function setClientBlockedAction(id: unknown, blocked: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsedId = clientId.safeParse(id);
  if (!parsedId.success || typeof blocked !== "boolean") return { ok: false, error: "Cliente no válido." };

  const { data, error } = await supabase
    .from("clients")
    .update({ blocked_at: blocked ? new Date().toISOString() : null })
    .eq("id", parsedId.data)
    .is("anonymized_at", null)
    .select("id");
  if (error) return serverError("clientes:bloqueo", error);
  if (data.length === 0) return { ok: false, error: "El cliente ya no existe." };

  revalidatePath("/app", "layout");
  return { ok: true, message: blocked ? "Cliente bloqueado: no aparecerá en listas para contactarlo." : "Cliente desbloqueado." };
}
