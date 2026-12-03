import "server-only";

import { createHmac } from "node:crypto";

import { headers } from "next/headers";
import { cache } from "react";
import { z } from "zod";

import { type ActionResult, serverError } from "@/lib/action-result";
import { isValidSlug } from "@/lib/slug";
import { createAdminClient } from "@/lib/supabase/admin";

/** Intentos de reserva por IP y barbero (solo cuentan los que pasaron Turnstile). */
export const BOOKING_RATE_LIMIT = { windowMinutes: 60, maxAttempts: 10 } as const;
/** Días de calendario que se revisan por página en el selector de fechas. */
export const DAYS_PER_PAGE = 21;

// Lo público del barbero: nada de metas, notas ni datos internos.
const PUBLIC_BARBER_COLUMNS =
  "id, slug, full_name, business_name, city, instagram, whatsapp_phone, timezone, buffer_minutes, slot_step_minutes, min_notice_hours, max_advance_days, cancellation_notice_hours, privacy_email, retention_years, ml_enabled";

export const loadPublicBarber = cache(async (slug: string) => {
  if (!isValidSlug(slug)) return null;
  const { data, error } = await createAdminClient().from("barbers").select(PUBLIC_BARBER_COLUMNS).eq("slug", slug).maybeSingle();
  if (error) throw new Error(`barbers: ${error.message}`);
  return data;
});

export type PublicBarber = NonNullable<Awaited<ReturnType<typeof loadPublicBarber>>>;

export function displayName(barber: { business_name: string; full_name: string }): string {
  return barber.business_name || barber.full_name || "Barbería";
}

export async function loadBookableServices(barberId: string) {
  const { data, error } = await createAdminClient()
    .from("services")
    .select("id, name, price, duration_minutes")
    .eq("barber_id", barberId)
    .eq("active", true)
    .order("name");
  if (error) throw new Error(`services: ${error.message}`);
  return data;
}

export const loadPublicAppointment = cache(async (token: string) => {
  if (!z.uuid().safeParse(token).success) return null;
  const { data, error } = await createAdminClient()
    .from("appointments")
    .select(
      "id, service_id, starts_at, status, price_charged, public_token, services(name, duration_minutes), clients(full_name, marketing_consent), barbers(id, slug, full_name, business_name, city, instagram, whatsapp_phone, timezone, cancellation_notice_hours, buffer_minutes, slot_step_minutes, min_notice_hours, max_advance_days)",
    )
    .eq("public_token", token)
    .maybeSingle();
  if (error) throw new Error(`appointments: ${error.message}`);
  return data;
});

export type PublicAppointment = NonNullable<Awaited<ReturnType<typeof loadPublicAppointment>>>;

/** Misma regla que cancel_public_appointment() en la BD; aquí solo decide qué botón mostrar. */
export function canCancel(appointment: { status: string; starts_at: string }, noticeHours: number, now = new Date()): boolean {
  if (appointment.status !== "pendiente" && appointment.status !== "confirmada") return false;
  return new Date(appointment.starts_at).getTime() - noticeHours * 3_600_000 >= now.getTime();
}

/** IP del visitante. En Vercel `x-forwarded-for` lo fija la plataforma (no lo controla el cliente). */
export async function clientIp(): Promise<string | null> {
  const requestHeaders = await headers();
  return requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || requestHeaders.get("x-real-ip") || null;
}

/** Seudónimo de la IP: HMAC con un secreto del servidor, para no guardar la IP real. */
export function hashIp(ip: string | null): string {
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY!)
    .update(ip ?? "desconocida")
    .digest("hex");
}

/**
 * Registra un intento público (reservar, cambiar la hora o anotarse en la lista de
 * espera) y devuelve un error si la IP superó el límite. null = puede seguir.
 */
export async function rateLimitError(barberId: string, ip: string | null): Promise<ActionResult | null> {
  const attempt = await createAdminClient().rpc("register_booking_attempt", {
    p_barber_id: barberId,
    p_ip_hash: hashIp(ip),
    p_window_minutes: BOOKING_RATE_LIMIT.windowMinutes,
    p_max_attempts: BOOKING_RATE_LIMIT.maxAttempts,
  });
  if (attempt.error) return serverError("publico:limite", attempt.error);
  if (!attempt.data) return { ok: false, error: "Demasiados intentos seguidos. Espera un rato o escríbele directo al negocio." };
  return null;
}

// Claves de prueba oficiales de Cloudflare: el widget siempre aprueba. Solo fuera de producción.
const TURNSTILE_TEST_KEYS = { siteKey: "1x00000000000000000000AA", secretKey: "1x0000000000000000000000000000000AA" };

/** null en producción sin configurar: la reserva online queda desactivada en vez de quedar sin protección. */
export function turnstileKeys(): { siteKey: string; secretKey: string } | null {
  const siteKey = process.env.TURNSTILE_SITE_KEY;
  const secretKey = process.env.TURNSTILE_SECRET_KEY;
  if (siteKey && secretKey) return { siteKey, secretKey };
  return process.env.NODE_ENV === "production" ? null : TURNSTILE_TEST_KEYS;
}

export async function verifyTurnstile(token: string, ip: string | null): Promise<boolean> {
  const keys = turnstileKeys();
  if (!keys) return false;
  const body = new URLSearchParams({ secret: keys.secretKey, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    const result = (await response.json()) as { success?: boolean; "error-codes"?: string[] };
    if (result.success !== true) console.warn(`[turnstile] rechazado: ${result["error-codes"]?.join(",") ?? "?"}`);
    return result.success === true;
  } catch (error) {
    console.error(`[turnstile] sin respuesta: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}
