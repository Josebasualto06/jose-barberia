"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { type ActionResult, serverError } from "@/lib/action-result";
import { requireBarber } from "@/lib/auth/require-barber";

const messageSchema = z.object({
  appointmentId: z.uuid(),
  kind: z.enum(["24h", "2h", "review"]),
});
const statusSchema = z.enum(["sent", "skipped"]);

// Las acciones reciben el destino ya enlazado con .bind() desde el servidor, pero
// viajan por el navegador: se validan igual que cualquier entrada.

/** Registra que el barbero envió (u omitió) un mensaje manual, para no ofrecérselo otra vez. */
export async function logMessageAction(target: unknown, status: unknown): Promise<ActionResult> {
  const { supabase, barberId } = await requireBarber();
  const parsedTarget = messageSchema.safeParse(target);
  const parsedStatus = statusSchema.safeParse(status);
  if (!parsedTarget.success || !parsedStatus.success) return { ok: false, error: "Datos no válidos." };
  const { appointmentId, kind } = parsedTarget.data;
  const statusValue = parsedStatus.data;

  const { error } = await supabase.from("reminder_log").insert({
    barber_id: barberId,
    appointment_id: appointmentId,
    kind,
    status: statusValue,
    method: "manual",
    sent_at: statusValue === "sent" ? new Date().toISOString() : null,
  });
  // Doble toque o dos pestañas: ya quedó registrado, que es lo que se pedía.
  if (error && error.code !== "23505") {
    if (error.code === "23503") return { ok: false, error: "La cita ya no existe." };
    return serverError("mensajes:registrar", error);
  }

  revalidatePath("/app");
  return { ok: true, message: statusValue === "sent" ? "Marcado como enviado." : "Omitido." };
}

export async function undoMessageAction(target: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsed = messageSchema.safeParse(target);
  if (!parsed.success) return { ok: false, error: "Datos no válidos." };

  const { error } = await supabase
    .from("reminder_log")
    .delete()
    .eq("appointment_id", parsed.data.appointmentId)
    .eq("kind", parsed.data.kind)
    .eq("method", "manual");
  if (error) return serverError("mensajes:deshacer", error);

  revalidatePath("/app");
  return { ok: true, message: "Listo, vuelve a la lista." };
}
