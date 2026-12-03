import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { MlOverview, MlRun } from "@/lib/ml";
import type { ForecastDay, MlModel } from "@/lib/ml-forecast";
import { formatLocalDate, utcToZonedParts } from "@/lib/time";

import { MlSwitch } from "./ml-switch";

const SWITCH_ID = "ml-enabled";
const pct = (value: number) => `${Math.round(value * 100)}%`;

const MODEL_TITLE: Record<MlModel, string> = {
  demand: "Demanda de las próximas 2 semanas",
  noshow: "Riesgo de inasistencia por cita",
};

const ACTIVE_TEXT: Record<MlModel, (run: MlRun) => string> = {
  demand: (run) => `Su error por día es ${pct(run.gain ?? 0)} menor que tu promedio por día y hora.`,
  noshow: (run) => `Acierta ${pct(run.gain ?? 0)} mejor que tu tasa histórica de inasistencias. Lo verás en el detalle de cada cita próxima.`,
};

function ModelStatus({ model, run, timeZone }: { model: MlModel; run: MlRun | undefined; timeZone: string }) {
  const trained = run && formatLocalDate(utcToZonedParts(run.trainedAt, timeZone).date, { day: "numeric", month: "short" });
  return (
    <li className="py-2">
      <p className="text-sm font-medium">{MODEL_TITLE[model]}</p>
      <p className="text-sm text-muted-foreground">
        {!run
          ? "Aún no se ha entrenado: el análisis se corre aparte, por ahora a mano una vez al mes."
          : run.promoted
            ? `Activo (entrenado el ${trained}). ${ACTIVE_TEXT[model](run)}`
            : `No se muestra (entrenado el ${trained}): ${run.reasons.join(" ") || "no le ganó a la regla simple."}`}
      </p>
    </li>
  );
}

const hourLabel = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

function ForecastTable({ days }: { days: ForecastDay[] }) {
  return (
    <table className="w-full text-sm tabular-nums">
      <caption className="sr-only">Citas esperadas por día en las próximas 2 semanas</caption>
      <thead>
        <tr className="text-muted-foreground">
          <th scope="col" className="border-b py-1 text-left font-medium">Día</th>
          <th scope="col" className="border-b py-1 text-right font-medium">Esperadas</th>
          <th scope="col" className="border-b py-1 text-right font-medium">Agendadas</th>
          <th scope="col" className="border-b py-1 text-right font-medium">Hora más movida</th>
        </tr>
      </thead>
      <tbody>
        {days.map((day) => (
          <tr key={day.date}>
            <td className="border-b py-1 capitalize">{formatLocalDate(day.date, { weekday: "short", day: "numeric", month: "short" })}</td>
            <td className="border-b py-1 text-right">
              ≈ {Math.round(day.expected)} <span className="text-xs text-muted-foreground">({day.low}–{day.high})</span>
            </td>
            <td className="border-b py-1 text-right">{day.booked}</td>
            <td className="border-b py-1 text-right">{hourLabel(day.peakHour)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function MlCard({ overview, timeZone }: { overview: MlOverview; timeZone: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Predicciones (beta)</CardTitle>
        <CardDescription>Aprenden de tu historial de citas y solo aparecen si le ganan a una regla simple (tu promedio).</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <MlSwitch id={SWITCH_ID} enabled={overview.enabled} />
          <div className="min-w-0">
            <label htmlFor={SWITCH_ID} className="text-sm font-medium">
              Activar predicciones
            </label>
            <p className="text-xs text-muted-foreground">
              Usa fechas, horas y asistencia de las citas (no nombres ni teléfonos). Mientras esté activo, tu aviso de privacidad lo
              menciona. Es una estimación: no la uses para negarle una hora a nadie.
            </p>
          </div>
        </div>

        {overview.enabled && (
          <>
            <ul className="divide-y">
              {(["demand", "noshow"] as const).map((model) => (
                <ModelStatus key={model} model={model} run={overview.runs[model]} timeZone={timeZone} />
              ))}
            </ul>
            {overview.forecast.length > 0 && (
              <div>
                <ForecastTable days={overview.forecast} />
                <p className="mt-2 text-xs text-muted-foreground">
                  Esperadas = citas que suele terminar teniendo ese día (entre paréntesis, el rango probable). Si hay muchas menos
                  agendadas, es un buen día para ofrecer horas.
                </p>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
