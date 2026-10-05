"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { safeNextPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";
import { type ActionResult, loginSchema, signupSchema } from "@/lib/validation/auth";

// Solo metadatos del error de Supabase: nunca registrar el input (contraseñas, emails).
function logAuthError(action: string, error: { code?: string; status?: number; message: string }) {
  console.error(`[auth:${action}] code=${error.code ?? "?"} status=${error.status ?? "?"} message=${error.message}`);
}

function invalid(error: z.ZodError): ActionResult {
  return {
    ok: false,
    error: "Revisa los campos marcados.",
    fieldErrors: z.flattenError(error).fieldErrors,
  };
}

export async function login(input: unknown, next?: string): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    logAuthError("login", error);
    // Mensaje genérico: no revelar si el correo existe.
    if (error.code === "email_not_confirmed") {
      return { ok: false, error: "Confirma tu correo antes de ingresar (revisa tu bandeja de entrada)." };
    }
    if (error.status === 429) {
      return { ok: false, error: "Demasiados intentos. Espera unos minutos y vuelve a probar." };
    }
    return { ok: false, error: "Correo o contraseña incorrectos." };
  }

  redirect(safeNextPath(next));
}

export async function signup(input: unknown): Promise<ActionResult> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { email, password, fullName, businessName } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/confirm`,
      // El trigger handle_new_user copia estos datos a public.barbers.
      data: { full_name: fullName, business_name: businessName },
    },
  });

  if (error) {
    logAuthError("signup", error);
    if (error.code === "weak_password") {
      return { ok: false, error: "La contraseña es muy débil o aparece en filtraciones conocidas." };
    }
    if (error.status === 429) {
      return { ok: false, error: "Demasiados intentos. Espera unos minutos y vuelve a probar." };
    }
    return { ok: false, error: "No pudimos crear la cuenta. Intenta de nuevo." };
  }

  // Con confirmación de email activa, Supabase responde igual exista o no el
  // correo (evita enumerar cuentas), así que el mensaje también es neutro.
  return { ok: true, message: "Te enviamos un correo para confirmar tu cuenta." };
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
