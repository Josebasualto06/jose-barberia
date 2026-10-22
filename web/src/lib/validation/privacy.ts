import { z } from "zod";

import { isRealDate } from "@/lib/booking-window";
import { REQUEST_CHANNELS, REQUEST_KINDS, type RequestChannel, type RequestKind, RETENTION_OPTIONS } from "@/lib/privacy";

const kinds = Object.keys(REQUEST_KINDS) as [RequestKind, ...RequestKind[]];
const channels = Object.keys(REQUEST_CHANNELS) as [RequestChannel, ...RequestChannel[]];
const notes = z.string().trim().max(500, "Máximo 500 caracteres.");

export const privacySettingsSchema = z.object({
  privacyEmail: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "El correo es demasiado largo.")
    .refine((value) => value === "" || z.email().safeParse(value).success, "Ingresa un correo válido.")
    .transform((value) => value || null),
  retentionYears: z.coerce
    .number()
    .int()
    .refine((value) => (RETENTION_OPTIONS as readonly number[]).includes(value), "Elige entre 1 y 10 años."),
});

export const privacyRequestSchema = z.object({
  clientId: z.union([z.literal(""), z.uuid()]).transform((value) => value || null),
  kind: z.enum(kinds, "Elige el tipo de solicitud."),
  channel: z.enum(channels, "Elige por dónde llegó."),
  receivedOn: z.string().refine(isRealDate, "Elige la fecha en que llegó."),
  notes,
});

export const resolveRequestSchema = z.object({
  id: z.uuid(),
  status: z.enum(["resuelta", "rechazada"]),
  notes,
});

export type PrivacySettingsInput = z.input<typeof privacySettingsSchema>;
export type PrivacyRequestInput = z.input<typeof privacyRequestSchema>;
