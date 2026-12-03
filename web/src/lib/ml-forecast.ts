/**
 * Predicciones de data-science/ para mostrar en la app (funciones puras; la carga
 * está en ml.ts). La app solo muestra corridas promovidas: las que le ganaron al
 * baseline según las reglas de data-science/src/jb_ml/config.py.
 */
import { z } from "zod";

export const ML_MODELS = ["demand", "noshow"] as const;
export type MlModel = (typeof ML_MODELS)[number];

export type RunMetrics = {
  /** Por qué no se muestra (texto para el barbero). Vacío si está promovido. */
  reasons: string[];
  /** Tasa histórica de inasistencias (solo noshow). */
  baseRate: number | null;
  /** Mejora sobre el baseline en la evaluación (0.12 = 12%). */
  gain: number | null;
};

// metrics es jsonb escrito por Python: se valida en vez de confiar en su forma.
const metricsSchema = z.object({
  reasons: z.array(z.string()).catch([]),
  base_rate: z.number().nullable().catch(null),
  skill: z.number().nullable().catch(null),
  improvement: z.number().nullable().catch(null),
});

export function parseRunMetrics(model: MlModel, metrics: unknown): RunMetrics {
  const parsed = metricsSchema.safeParse(metrics ?? {});
  if (!parsed.success) return { reasons: [], baseRate: null, gain: null };
  const { reasons, base_rate, skill, improvement } = parsed.data;
  return { reasons, baseRate: base_rate, gain: model === "noshow" ? skill : improvement };
}

/** Menor k con P(X ≤ k) ≥ q, para X ~ Poisson(mean). */
export function poissonQuantile(mean: number, q: number): number {
  if (!(mean > 0)) return 0;
  let k = 0;
  let term = Math.exp(-mean);
  let cumulative = term;
  while (cumulative < q && k < 10_000) {
    k++;
    term *= mean / k;
    cumulative += term;
  }
  return k;
}

export type ForecastRow = { date: string; hour: number; predicted_bookings: number };
export type ForecastDay = { date: string; expected: number; low: number; high: number; peakHour: number; booked: number };

/**
 * Totales por día. El rango (80%) trata el día como Poisson con la suma de las medias
 * por hora: no incluye la incertidumbre del propio modelo, así que es optimista.
 */
export function summarizeForecast(rows: ForecastRow[], bookedByDate: Record<string, number>): ForecastDay[] {
  const byDate = new Map<string, ForecastRow[]>();
  for (const row of rows) byDate.set(row.date, [...(byDate.get(row.date) ?? []), row]);
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, hours]) => {
      const expected = hours.reduce((sum, hour) => sum + hour.predicted_bookings, 0);
      const peak = hours.reduce((best, hour) => (hour.predicted_bookings > best.predicted_bookings ? hour : best));
      return {
        date,
        expected,
        low: poissonQuantile(expected, 0.1),
        high: poissonQuantile(expected, 0.9),
        peakHour: peak.hour,
        booked: bookedByDate[date] ?? 0,
      };
    });
}

/** Riesgo "alto" = al menos el doble de lo normal y no menos de 15%. */
export function noShowRisk(probability: number, baseRate: number | null) {
  return {
    percent: Math.round(probability * 100),
    basePercent: baseRate === null ? null : Math.round(baseRate * 100),
    high: probability >= Math.max(0.15, 2 * (baseRate ?? 0)),
  };
}
