import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

export const DEFAULT_TIMEZONE = "America/Santiago";

/** 0 = domingo, igual que la BD y Date.getDay(). */
export const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"] as const;
/** Orden de presentación: la semana del barbero empieza el lunes. */
export const WEEKDAY_DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

/**
 * Hora de pared en `timeZone` ("2026-10-20" + "14:00") -> instante UTC.
 * En el cambio de horario de Chile: una hora inexistente avanza a la siguiente
 * válida y una hora repetida toma la primera ocurrencia (la más temprana).
 */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(new TZDate(year, month - 1, day, hours, minutes, timeZone).getTime());
}

/** Instante -> fecha y hora de pared en `timeZone`, para rellenar inputs. */
export function utcToZonedParts(instant: string | Date, timeZone: string): { date: string; time: string } {
  const zoned = new TZDate(new Date(instant).getTime(), timeZone);
  return { date: format(zoned, "yyyy-MM-dd"), time: format(zoned, "HH:mm") };
}

/** "lun 20 oct, 14:00" en la zona del barbero. */
export function formatDateTime(instant: string | Date, timeZone: string): string {
  return new Intl.DateTimeFormat("es-CL", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instant));
}

/**
 * Fecha local "2026-10-20" -> "martes 20 de octubre". Se formatea a mediodía UTC
 * con zona UTC para que ningún desfase horario mueva el día.
 */
export function formatLocalDate(date: string, options: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" }): string {
  return new Intl.DateTimeFormat("es-CL", { ...options, timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

/** "14:30" en la zona del barbero. */
export function formatTime(instant: string | Date, timeZone: string): string {
  return utcToZonedParts(instant, timeZone).time;
}

/** "2026-10-20" + n días, sin pasar por zonas horarias. */
export function addDaysToDate(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const result = new Date(Date.UTC(year, month - 1, day + days));
  return result.toISOString().slice(0, 10);
}
