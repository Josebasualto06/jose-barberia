import { z } from "zod";

import { parseClpInput } from "@/lib/money";
import { normalizePhone } from "@/lib/phone";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige una fecha.");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Elige una hora.");

/** "" = usar el precio del servicio; si no, pesos enteros con la regla chilena ("12.000"). */
const optionalPrice = z.string().transform((value, ctx) => {
  if (value.trim() === "") return null;
  const price = parseClpInput(value);
  if (!Number.isInteger(price) || price < 0 || price > 1_000_000) {
    ctx.addIssue({ code: "custom", message: "Escribe el precio sin decimales. Ej: 12.000" });
    return z.NEVER;
  }
  return price;
});

export const appointmentSchema = z
  .object({
    clientId: z.string(),
    newClientName: z.string().trim().max(120, "Máximo 120 caracteres."),
    newClientPhone: z.string().trim(),
    serviceId: z.string().min(1, "Elige un servicio.").pipe(z.uuid("Elige un servicio.")),
    date: isoDate,
    time: hhmm,
    notes: z.string().trim().max(1000, "Máximo 1000 caracteres."),
    price: optionalPrice,
  })
  .transform((value, ctx) => {
    if (value.clientId) {
      if (!z.uuid().safeParse(value.clientId).success) {
        ctx.addIssue({ code: "custom", path: ["clientId"], message: "Cliente no válido." });
        return z.NEVER;
      }
      return { ...value, client: { kind: "existing" as const, id: value.clientId } };
    }
    if (!value.newClientName) {
      ctx.addIssue({ code: "custom", path: ["newClientName"], message: "Elige un cliente o escribe el nombre de uno nuevo." });
    }
    const phone = normalizePhone(value.newClientPhone);
    if (!phone) ctx.addIssue({ code: "custom", path: ["newClientPhone"], message: "Número no válido. Ej: 9 1234 5678" });
    if (!value.newClientName || !phone) return z.NEVER;
    return { ...value, client: { kind: "new" as const, fullName: value.newClientName, phone } };
  });

export const rescheduleSchema = z.object({
  serviceId: z.uuid("Elige un servicio."),
  date: isoDate,
  time: hhmm,
});

export const appointmentDetailsSchema = z.object({
  notes: z.string().trim().max(1000, "Máximo 1000 caracteres."),
  price: optionalPrice,
});

export const appointmentStatusSchema = z.enum(["pendiente", "confirmada", "completada", "cancelada", "no_show"]);

export type AppointmentInput = z.input<typeof appointmentSchema>;
export type RescheduleInput = z.input<typeof rescheduleSchema>;
export type AppointmentDetailsInput = z.input<typeof appointmentDetailsSchema>;
