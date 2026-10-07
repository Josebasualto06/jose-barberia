"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { type ActionResult, invalidInput, serverError } from "@/lib/action-result";
import { activeAppointmentsIn } from "@/lib/agenda";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { addDaysToDate, formatDateTime, zonedToUtc } from "@/lib/time";
import { timeBlockSchema } from "@/lib/validation/business";

export async function createTimeBlock(input: unknown): Promise<ActionResult> {
  const { supabase, barberId } = await requireBarber();
  const parsed = timeBlockSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const block = parsed.data;

  // Zona del barbero (BD), no la del navegador: un bloqueo es en hora de Chile.
  const { timezone } = await getBarber();
  const startsAt = block.allDay
    ? zonedToUtc(block.startDate, "00:00", timezone)
    : zonedToUtc(block.startDate, block.startTime, timezone);
  const endsAt = block.allDay
    ? zonedToUtc(addDaysToDate(block.endDate, 1), "00:00", timezone)
    : zonedToUtc(block.endDate, block.endTime, timezone);

  if (endsAt <= startsAt) {
    return { ok: false, error: "El término debe ser después del inicio.", fieldErrors: { endDate: ["Revisa las fechas."] } };
  }

  const { error } = await supabase.from("time_blocks").insert({
    barber_id: barberId,
    starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(),
    reason: block.reason || null,
  });
  if (error) return serverError("bloqueos:create", error);
  revalidatePath("/app", "layout");

  // El bloqueo se crea igual (decide el barbero), pero se avisa qué citas quedaron dentro.
  const conflicts = await activeAppointmentsIn(supabase, { start: startsAt, end: endsAt });
  if (conflicts.length > 0) {
    const list = conflicts
      .slice(0, 3)
      .map((appointment) => `${appointment.clients?.full_name ?? "Cliente"} (${formatDateTime(appointment.starts_at, timezone)})`)
      .join(", ");
    const more = conflicts.length > 3 ? ` y ${conflicts.length - 3} más` : "";
    return {
      ok: true,
      warning: `Bloqueo agregado, pero ${conflicts.length === 1 ? "hay 1 cita" : `hay ${conflicts.length} citas`} dentro: ${list}${more}. Reagéndalas o cancélalas desde la agenda.`,
    };
  }
  return { ok: true, message: "Bloqueo agregado." };
}

export async function deleteTimeBlock(id: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "Bloqueo no válido." };

  const { data, error } = await supabase.from("time_blocks").delete().eq("id", parsed.data).select("id");
  if (error) return serverError("bloqueos:delete", error);
  if (data.length === 0) return { ok: false, error: "El bloqueo ya no existe." };

  revalidatePath("/app/bloqueos");
  return { ok: true, message: "Bloqueo eliminado." };
}
