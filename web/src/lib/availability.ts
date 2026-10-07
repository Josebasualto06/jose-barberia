import { addDaysToDate, utcToZonedParts, zonedToUtc } from "@/lib/time";

const MINUTE = 60_000;

export type Interval = { start: Date; end: Date };
export type HoursBlock = { weekday: number; opens: string; closes: string };

export type AvailabilityInput = {
  /** Día local del barbero, "YYYY-MM-DD". */
  date: string;
  timeZone: string;
  hours: HoursBlock[];
  /** Ocupado: bloqueos y citas activas (su ends_at ya incluye el descanso). */
  busy: Interval[];
  durationMinutes: number;
  bufferMinutes: number;
  stepMinutes: number;
  now: Date;
  /** Anticipación mínima para reservar (0 para el barbero). */
  minNoticeHours: number;
  /** Días hacia adelante que se pueden reservar; sin valor = sin límite. */
  maxAdvanceDays?: number;
};

export type Slot = {
  start: Date;
  /** Fin de lo que ocupa la cita: duración + descanso (igual que ends_at en la BD). */
  end: Date;
  /** Hora local "HH:mm" para mostrar. */
  time: string;
};

/** 0 = domingo, calculado sobre la fecha local (sin zonas horarias). */
export function weekdayOf(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * Horas en que puede empezar una cita ese día.
 * - El servicio debe terminar antes del cierre del bloque; el descanso puede pasarlo.
 * - Los inicios se alinean a `stepMinutes` contando desde la apertura del bloque.
 * - Se descarta todo lo que se cruce con `busy` (intervalos semiabiertos, como la BD).
 * Los bloques de horario nunca cruzan la medianoche y el cambio de hora en Chile
 * ocurre a medianoche, así que dentro de un bloque el desfase UTC es constante.
 */
export function computeFreeSlots(input: AvailabilityInput): Slot[] {
  const { date, timeZone, durationMinutes, bufferMinutes, stepMinutes, now } = input;
  const today = utcToZonedParts(now, timeZone).date;
  if (date < today) return [];
  if (input.maxAdvanceDays !== undefined && date > addDaysToDate(today, input.maxAdvanceDays)) return [];

  const earliest = now.getTime() + input.minNoticeHours * 60 * MINUTE;
  const weekday = weekdayOf(date);
  const blocks = input.hours
    .filter((block) => block.weekday === weekday)
    .sort((a, b) => a.opens.localeCompare(b.opens));

  const slots: Slot[] = [];
  for (const block of blocks) {
    const opens = zonedToUtc(date, block.opens.slice(0, 5), timeZone).getTime();
    const closes = zonedToUtc(date, block.closes.slice(0, 5), timeZone).getTime();

    for (let start = opens; start + durationMinutes * MINUTE <= closes; start += stepMinutes * MINUTE) {
      if (start < earliest) continue;
      const candidate = { start: new Date(start), end: new Date(start + (durationMinutes + bufferMinutes) * MINUTE) };
      if (input.busy.some((interval) => overlaps(candidate, interval))) continue;
      slots.push({ ...candidate, time: utcToZonedParts(candidate.start, timeZone).time });
    }
  }
  return slots;
}

/** Inicio y fin (exclusivo) de un día local en UTC: respeta días de 23 o 25 horas. */
export function dayBoundsUtc(date: string, timeZone: string): Interval {
  return { start: zonedToUtc(date, "00:00", timeZone), end: zonedToUtc(addDaysToDate(date, 1), "00:00", timeZone) };
}
