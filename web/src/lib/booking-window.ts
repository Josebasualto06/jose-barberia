import { daysBetween } from "@/lib/periods";
import { addDaysToDate } from "@/lib/time";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-02-30" no es una fecha: debe sobrevivir ida y vuelta por Date. */
export function isRealDate(value: unknown): value is string {
  return typeof value === "string" && ISO_DATE.test(value) && addDaysToDate(value, 0) === value;
}

export type BookingWindow = { from: string; days: number; previous: string | null; next: string | null };

/**
 * Página de fechas reservables: desde `requestedFrom` (si cae dentro de hoy … hoy +
 * maxAdvanceDays) y `pageSize` días como máximo, sin pasarse del límite del barbero.
 */
export function bookingWindow(today: string, maxAdvanceDays: number, requestedFrom: unknown, pageSize: number): BookingWindow {
  const last = addDaysToDate(today, maxAdvanceDays);
  const from = isRealDate(requestedFrom) && requestedFrom >= today && requestedFrom <= last ? requestedFrom : today;
  const days = Math.min(pageSize, daysBetween(from, last) + 1);
  const next = addDaysToDate(from, days);
  return {
    from,
    days,
    previous: from > today ? (daysBetween(today, from) > pageSize ? addDaysToDate(from, -pageSize) : today) : null,
    next: next <= last ? next : null,
  };
}
