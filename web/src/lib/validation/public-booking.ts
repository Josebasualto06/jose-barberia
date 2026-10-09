import { z } from "zod";

import { normalizePhone } from "@/lib/phone";

export const publicBookingSchema = z.object({
  slug: z.string().max(50),
  serviceId: z.uuid("Elige un servicio."),
  startsAt: z.iso.datetime("Elige una hora."),
  fullName: z.string().trim().min(2, "Escribe tu nombre y apellido.").max(120, "Máximo 120 caracteres."),
  phone: z
    .string()
    .trim()
    .transform((value, ctx) => {
      const phone = normalizePhone(value);
      if (!phone) {
        ctx.addIssue({ code: "custom", message: "Número no válido. Ej: 9 1234 5678" });
        return z.NEVER;
      }
      return phone;
    }),
  privacy: z.boolean().refine((accepted) => accepted, "Debes aceptar el aviso de privacidad para reservar."),
  marketing: z.boolean(),
  turnstileToken: z.string().min(1, "Espera la verificación anti-robots (aparece arriba del botón).").max(2048),
});

export type PublicBookingInput = z.input<typeof publicBookingSchema>;
export type PublicBookingOutput = z.output<typeof publicBookingSchema>;
