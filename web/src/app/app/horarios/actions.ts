"use server";

import { revalidatePath } from "next/cache";

import { type ActionResult, invalidInput, serverError } from "@/lib/action-result";
import { requireBarber } from "@/lib/auth/require-barber";
import { businessHoursSchema } from "@/lib/validation/business";

export async function saveBusinessHours(input: unknown): Promise<ActionResult> {
  const { supabase } = await requireBarber();
  const parsed = businessHoursSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  // Una sola transacción en la BD: si algo falla, el horario anterior queda intacto.
  const { error } = await supabase.rpc("set_business_hours", { p_hours: parsed.data.blocks });

  if (error?.code === "23P01") return { ok: false, error: "Hay bloques que se cruzan el mismo día." };
  if (error) return serverError("horarios:save", error);

  revalidatePath("/app", "layout");
  return { ok: true, message: "Horario guardado." };
}
