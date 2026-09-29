import { z } from "zod";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "El correo es demasiado largo.")
  .pipe(z.email("Ingresa un correo válido."));

// Coincide con supabase/config.toml (mínimo 8, letras y dígitos). El máximo de
// 72 se debe a que bcrypt ignora los bytes siguientes.
const password = z
  .string()
  .min(8, "Mínimo 8 caracteres.")
  .max(72, "Máximo 72 caracteres.")
  .regex(/[A-Za-z]/, "Debe incluir al menos una letra.")
  .regex(/\d/, "Debe incluir al menos un número.");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Ingresa tu contraseña."),
});

export const signupSchema = z
  .object({
    fullName: z.string().trim().min(1, "Ingresa tu nombre.").max(120, "Máximo 120 caracteres."),
    businessName: z
      .string()
      .trim()
      .min(1, "Ingresa el nombre de tu barbería.")
      .max(120, "Máximo 120 caracteres."),
    email,
    password,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Las contraseñas no coinciden.",
  });

export type LoginInput = z.input<typeof loginSchema>;
export type SignupInput = z.input<typeof signupSchema>;

export type ActionResult =
  | { ok: true; message?: string }
  | { ok: false; error: string; fieldErrors?: Partial<Record<string, string[]>> };
