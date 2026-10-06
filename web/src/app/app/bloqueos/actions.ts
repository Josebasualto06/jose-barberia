"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { type ActionResult, invalidInput, serverError } from "@/lib/action-result";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { addDaysToDate, zonedToUtc } from "@/lib/time";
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

  revalidatePath("/app/bloqueos");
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
