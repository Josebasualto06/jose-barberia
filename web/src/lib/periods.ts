import { addDaysToDate } from "@/lib/time";

export const PERIODS = { 30: "30 días", 90: "3 meses", 365: "12 meses" } as const;
export type Period = keyof typeof PERIODS;
export const PERIOD_OPTIONS: readonly Period[] = [30, 90, 365];

export function parsePeriod(value: unknown): Period {
  const number = Number(value);
  return number === 90 || number === 365 ? number : 30;
}

export type Kpi = { value: number; previous: number | null };

/** Variación relativa; null si no hay base para comparar. */
export function delta(kpi: Kpi): number | null {
  if (kpi.previous === null || kpi.previous === 0) return null;
  return (kpi.value - kpi.previous) / kpi.previous;
}

const weekdayIndex = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/**
 * Inicio del período alineado a unidades completas (semanas desde el lunes o meses),
 * para que la primera barra no sea una semana o mes a medias que parezca malo.
 */
export function periodStart(today: string, period: Period): string {
  if (period === 30) return addDaysToDate(today, -29);
  if (period === 90) return addDaysToDate(addDaysToDate(today, -((weekdayIndex(today) + 6) % 7)), -7 * 12);
  const [year, month] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 - 11, 1)).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}
