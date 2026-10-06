"use server";

import { redirect } from "next/navigation";

import { type ActionResult, invalidInput } from "@/lib/action-result";
import { safeNextPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";
import { loginSchema } from "@/lib/validation/auth";

// Solo metadatos del error de Supabase: nunca registrar el input (contraseñas, emails).
function logAuthError(action: string, error: { code?: string; status?: number; message: string }) {
  console.error(`[auth:${action}] code=${error.code ?? "?"} status=${error.status ?? "?"} message=${error.message}`);
}

export async function login(input: unknown, next?: string): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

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

export async function logout(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
