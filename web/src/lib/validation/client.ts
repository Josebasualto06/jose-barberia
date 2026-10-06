import { z } from "zod";

import { normalizePhone } from "@/lib/phone";

export const clientSchema = z.object({
  fullName: z.string().trim().min(1, "Ingresa el nombre.").max(120, "Máximo 120 caracteres."),
  phone: z
    .string()
    .trim()
    .min(1, "Ingresa el teléfono.")
    .transform((value, ctx) => {
      const normalized = normalizePhone(value);
      if (!normalized) {
        ctx.addIssue({ code: "custom", message: "Número no válido. Ej: 9 1234 5678" });
        return z.NEVER;
      }
      return normalized;
    }),
  notes: z.string().trim().max(2000, "Máximo 2000 caracteres."),
  isFavorite: z.boolean(),
  marketingConsent: z.boolean(),
});

export type ClientInput = z.input<typeof clientSchema>;
