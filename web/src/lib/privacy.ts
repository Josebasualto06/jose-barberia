import { addDaysToDate } from "@/lib/time";

/** Derechos del titular (Ley 21.719, arts. 5 a 9). */
export const REQUEST_KINDS = {
  acceso: "Acceso: quiere una copia de sus datos",
  rectificacion: "Rectificación: corregir un dato",
  supresion: "Supresión: eliminar sus datos",
  oposicion: "Oposición: no recibir promociones",
  portabilidad: "Portabilidad: llevarse sus datos",
  bloqueo: "Bloqueo: suspender el uso de sus datos",
} as const;

export const REQUEST_CHANNELS = { correo: "Correo", whatsapp: "WhatsApp", presencial: "En persona", otro: "Otro" } as const;

export type RequestKind = keyof typeof REQUEST_KINDS;
export type RequestChannel = keyof typeof REQUEST_CHANNELS;

/**
 * Plazo para responder: 30 días corridos, prorrogable una vez (art. 11 según guías
 * especializadas; el texto oficial de BCN no se pudo leer en línea: confirmar).
 */
export const RESPONSE_DAYS = 30;

export function responseDueDate(receivedOn: string): string {
  return addDaysToDate(receivedOn, RESPONSE_DAYS);
}

/** Fecha que muestra el aviso de privacidad. Cambiarla cuando cambie su contenido. */
export const PRIVACY_NOTICE_UPDATED = "2026-10-22";

export const RETENTION_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
