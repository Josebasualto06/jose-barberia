"use server";

import { revalidatePath } from "next/cache";

import { type ActionResult, invalidInput, serverError } from "@/lib/action-result";
import { requireBarber } from "@/lib/auth/require-barber";
import { businessSettingsSchema } from "@/lib/validation/business";

export async function updateBusinessSettings(input: unknown): Promise<ActionResult> {
  const { supabase, barberId } = await requireBarber();
  const parsed = businessSettingsSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const settings = parsed.data;

  const { error } = await supabase
    .from("barbers")
    .update({
      full_name: settings.fullName,
      business_name: settings.businessName,
      city: settings.city,
      slug: settings.slug,
      whatsapp_phone: settings.whatsappPhone,
      instagram: settings.instagram,
      slot_step_minutes: settings.slotStepMinutes,
      buffer_minutes: settings.bufferMinutes,
      min_notice_hours: settings.minNoticeHours,
      max_advance_days: settings.maxAdvanceDays,
      cancellation_notice_hours: settings.cancellationNoticeHours,
      review_url: settings.reviewUrl,
      remind_day_before: settings.remindDayBefore,
      remind_same_day: settings.remindSameDay,
    })
    .eq("id", barberId);

  if (error?.code === "23505") {
    return { ok: false, error: "Ese link ya está en uso.", fieldErrors: { slug: ["Ese link ya está en uso. Prueba otro."] } };
  }
  if (error) return serverError("negocio:update", error);

  revalidatePath("/app", "layout");
  return { ok: true, message: "Datos del negocio guardados." };
}
