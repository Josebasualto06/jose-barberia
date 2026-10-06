"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { type ActionResult, invalidInput, serverError } from "@/lib/action-result";
import { requireBarber } from "@/lib/auth/require-barber";
import { serviceSchema } from "@/lib/validation/business";

const serviceId = z.uuid();

function revalidate() {
  revalidatePath("/app", "layout");
}

export async function createService(input: unknown): Promise<ActionResult> {
  const { supabase, barberId } = await requireBarber();
  const parsed = serviceSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { name, price, durationMinutes, active } = parsed.data;

  const { error } = await supabase
    .from("services")
    .insert({ barber_id: barberId, name, price, duration_minutes: durationMinutes, active });
  if (error) return serverError("servicios:create", error);

  revalidate();
  return { ok: true, message: "Servicio creado." };
}

export async function updateService(id: unknown, input: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsedId = serviceId.safeParse(id);
  const parsed = serviceSchema.safeParse(input);
  if (!parsedId.success) return { ok: false, error: "Servicio no válido." };
  if (!parsed.success) return invalidInput(parsed.error);
  const { name, price, durationMinutes, active } = parsed.data;

  const { data, error } = await supabase
    .from("services")
    .update({ name, price, duration_minutes: durationMinutes, active })
    .eq("id", parsedId.data)
    .select("id");
  if (error) return serverError("servicios:update", error);
  if (data.length === 0) return { ok: false, error: "El servicio ya no existe." };

  revalidate();
  return { ok: true, message: "Servicio actualizado." };
}

export async function deleteService(id: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsedId = serviceId.safeParse(id);
  if (!parsedId.success) return { ok: false, error: "Servicio no válido." };

  // Se intenta borrar y se reacciona al error de FK (23503) en vez de revisar
  // antes: no hay ventana entre la verificación y el borrado.
  const removed = await supabase.from("services").delete().eq("id", parsedId.data).select("id");
  if (!removed.error) {
    if (removed.data.length === 0) return { ok: false, error: "El servicio ya no existe." };
    revalidate();
    return { ok: true, message: "Servicio eliminado." };
  }
  if (removed.error.code !== "23503") return serverError("servicios:delete", removed.error);

  const deactivated = await supabase.from("services").update({ active: false }).eq("id", parsedId.data);
  if (deactivated.error) return serverError("servicios:deactivate", deactivated.error);

  revalidate();
  return { ok: true, message: "Tiene citas en su historial: se desactivó en vez de borrarse." };
}
