import { z } from "zod";

import { isRealDate } from "@/lib/booking-window";
import { normalizePhone } from "@/lib/phone";

const fullName = z.string().trim().min(2, "Escribe tu nombre y apellido.").max(120, "Máximo 120 caracteres.");

const phone = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const normalized = normalizePhone(value);
    if (!normalized) {
      ctx.addIssue({ code: "custom", message: "Número no válido. Ej: 9 1234 5678" });
      return z.NEVER;
    }
    return normalized;
  });

const privacy = z.boolean().refine((accepted) => accepted, "Debes aceptar el aviso de privacidad para continuar.");
const turnstileToken = z.string().min(1, "Espera la verificación anti-robots (aparece arriba del botón).").max(2048);

export const publicBookingSchema = z.object({
  slug: z.string().max(50),
  serviceId: z.uuid("Elige un servicio."),
  startsAt: z.iso.datetime("Elige una hora."),
  fullName,
  phone,
  privacy,
  marketing: z.boolean(),
  turnstileToken,
});

export const publicWaitlistSchema = z.object({
  slug: z.string().max(50),
  serviceId: z.uuid("Elige un servicio."),
  desiredDate: z.string().refine(isRealDate, "Elige el día que quieres."),
  note: z.string().trim().max(150, "Máximo 150 caracteres."),
  fullName,
  phone,
  privacy,
  turnstileToken,
});

export const publicRescheduleSchema = z.object({
  token: z.uuid(),
  startsAt: z.iso.datetime("Elige una hora."),
});

export type PublicBookingInput = z.input<typeof publicBookingSchema>;
export type PublicBookingOutput = z.output<typeof publicBookingSchema>;
export type PublicWaitlistInput = z.input<typeof publicWaitlistSchema>;
export type PublicWaitlistOutput = z.output<typeof publicWaitlistSchema>;
