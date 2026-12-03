"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { type ActionResult, invalidInput, serverError } from "@/lib/action-result";
import { requireBarber } from "@/lib/auth/require-barber";
import { parseClpInput } from "@/lib/money";

const goalSchema = z.object({
  goal: z
    .string()
    .transform((value) => (value.trim() === "" ? 0 : parseClpInput(value)))
    .pipe(z.number({ error: "Escribe la meta sin decimales. Ej: 2.000.000" }).int().min(0).max(100_000_000, "Máximo $100.000.000.")),
});

/** Meta 0 (o vacía) = sin meta. */
export async function setMonthlyGoalAction(input: unknown): Promise<ActionResult> {
  const { supabase, barberId } = await requireBarber();
  const parsed = goalSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const goal = parsed.data.goal > 0 ? parsed.data.goal : null;
  const { error } = await supabase.from("barbers").update({ monthly_revenue_goal: goal }).eq("id", barberId);
  if (error) return serverError("estadisticas:meta", error);

  revalidatePath("/app", "layout");
  return { ok: true, message: goal ? "Meta guardada." : "Meta eliminada." };
}

const mlSchema = z.object({ enabled: z.boolean() });

/** Interruptor de predicciones: el job de data-science/ solo entrena a quien lo tiene encendido. */
export async function setMlEnabledAction(input: unknown): Promise<ActionResult> {
  const { supabase, barberId } = await requireBarber();
  const parsed = mlSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const { error } = await supabase.from("barbers").update({ ml_enabled: parsed.data.enabled }).eq("id", barberId);
  if (error) return serverError("estadisticas:ml", error);

  revalidatePath("/app", "layout");
  // El aviso público de privacidad menciona las predicciones solo si están encendidas.
  revalidatePath("/reservar/[slug]/privacidad", "page");
  return { ok: true, message: parsed.data.enabled ? "Predicciones activadas." : "Predicciones desactivadas." };
}
