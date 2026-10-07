import { z } from "zod";

export type ActionResult =
  | { ok: true; message?: string; warning?: string }
  | { ok: false; error: string; fieldErrors?: Partial<Record<string, string[]>> };

export function invalidInput(error: z.ZodError): ActionResult {
  return { ok: false, error: "Revisa los campos marcados.", fieldErrors: z.flattenError(error).fieldErrors };
}

/** Registra el error real en el servidor y devuelve un mensaje genérico. */
export function serverError(context: string, error: { code?: string; message: string }): ActionResult {
  console.error(`[${context}] code=${error.code ?? "?"} message=${error.message}`);
  return { ok: false, error: "No se pudo guardar. Intenta de nuevo." };
}
