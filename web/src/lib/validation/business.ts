import { z } from "zod";

import { parseClpInput } from "@/lib/money";
import { normalizePhone } from "@/lib/phone";
import { isValidSlug } from "@/lib/slug";

const optionalText = (max: number) => z.string().trim().max(max, `Máximo ${max} caracteres.`);

const whatsapp = z
  .string()
  .trim()
  .transform((value, ctx) => {
    if (!value) return null;
    const normalized = normalizePhone(value);
    if (!normalized) {
      ctx.addIssue({ code: "custom", message: "Número no válido. Ej: 9 1234 5678" });
      return z.NEVER;
    }
    return normalized;
  });

const instagram = z
  .string()
  .trim()
  .transform((value) =>
    value
      .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
      .replace(/^@/, "")
      .replace(/\/.*$/, ""),
  )
  .refine((value) => value === "" || /^[A-Za-z0-9._]{1,30}$/.test(value), "Usuario de Instagram no válido.")
  .transform((value) => value || null);

/** Link de reseñas (Google, Instagram...): va dentro de mensajes a clientes, así que solo https. */
const reviewUrl = z
  .string()
  .trim()
  .max(500, "Máximo 500 caracteres.")
  .refine((value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !/\s/.test(value);
    } catch {
      return false;
    }
  }, "Pega el link completo, empezando con https://")
  .transform((value) => value || null);

export const SLOT_STEPS = [5, 10, 15, 20, 30, 60] as const;

export const businessSettingsSchema = z.object({
  fullName: z.string().trim().min(1, "Ingresa tu nombre.").max(120, "Máximo 120 caracteres."),
  businessName: z.string().trim().min(1, "Ingresa el nombre de la barbería.").max(120, "Máximo 120 caracteres."),
  city: optionalText(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .refine(isValidSlug, "Usa 3 a 50 letras minúsculas, números o guiones (sin tildes ni espacios)."),
  whatsappPhone: whatsapp,
  instagram,
  slotStepMinutes: z
    .number()
    .int()
    .refine((value) => (SLOT_STEPS as readonly number[]).includes(value), "Intervalo no válido."),
  bufferMinutes: z.number().int().min(0, "Mínimo 0.").max(120, "Máximo 120 minutos."),
  minNoticeHours: z.number().int().min(0, "Mínimo 0.").max(168, "Máximo 168 horas (7 días)."),
  maxAdvanceDays: z.number().int().min(1, "Mínimo 1 día.").max(365, "Máximo 365 días."),
  cancellationNoticeHours: z.number().int().min(0, "Mínimo 0.").max(168, "Máximo 168 horas (7 días)."),
  reviewUrl,
  remindDayBefore: z.boolean(),
  remindSameDay: z.boolean(),
});

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora no válida.");

export const hoursBlockSchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    opens: hhmm,
    closes: hhmm,
  })
  .refine((block) => block.closes > block.opens, { path: ["closes"], message: "Debe ser después de la apertura." });

export const businessHoursSchema = z
  .object({ blocks: z.array(hoursBlockSchema).max(42, "Demasiados bloques.") })
  .superRefine(({ blocks }, ctx) => {
    blocks.forEach((block, index) => {
      const overlaps = blocks.some(
        (other, otherIndex) =>
          otherIndex !== index &&
          other.weekday === block.weekday &&
          other.opens < block.closes &&
          block.opens < other.closes,
      );
      if (overlaps) {
        ctx.addIssue({ code: "custom", path: ["blocks", index, "opens"], message: "Se cruza con otro bloque del mismo día." });
      }
    });
  });

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida.");

export const timeBlockSchema = z
  .object({
    allDay: z.boolean(),
    startDate: isoDate,
    startTime: z.string(),
    endDate: isoDate,
    endTime: z.string(),
    reason: optionalText(200),
  })
  .superRefine((block, ctx) => {
    if (!block.allDay) {
      for (const field of ["startTime", "endTime"] as const) {
        if (!hhmm.safeParse(block[field]).success) {
          ctx.addIssue({ code: "custom", path: [field], message: "Hora no válida." });
        }
      }
    }
    const start = block.allDay ? block.startDate : `${block.startDate}T${block.startTime}`;
    const end = block.allDay ? block.endDate : `${block.endDate}T${block.endTime}`;
    const valid = block.allDay ? end >= start : end > start;
    if (!valid) ctx.addIssue({ code: "custom", path: ["endDate"], message: "El término debe ser después del inicio." });
  });

export const serviceSchema = z.object({
  name: z.string().trim().min(1, "Ingresa un nombre.").max(80, "Máximo 80 caracteres."),
  // Texto, no <input type="number">: el navegador lee "12.000" como 12 (punto decimal).
  price: z
    .string()
    .transform(parseClpInput)
    .pipe(
      z
        .number({ error: "Escribe el precio sin decimales. Ej: 12.000" })
        .int()
        .min(0, "Mínimo $0.")
        .max(1_000_000, "Máximo $1.000.000."),
    ),
  durationMinutes: z
    .number({ error: "Ingresa la duración." })
    .int()
    .min(5, "Mínimo 5 minutos.")
    .max(480, "Máximo 8 horas."),
  active: z.boolean(),
});

export type BusinessSettingsInput = z.input<typeof businessSettingsSchema>;
export type BusinessHoursInput = z.input<typeof businessHoursSchema>;
export type TimeBlockInput = z.input<typeof timeBlockSchema>;
export type ServiceInput = z.input<typeof serviceSchema>;
