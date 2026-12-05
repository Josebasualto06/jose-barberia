import type { WeekdayHourRow } from "@/lib/insights";
import { WEEKDAY_DISPLAY_ORDER, WEEKDAYS } from "@/lib/time";

// Rampa ordinal de un solo tono (dorado), validada sobre la tarjeta de cada modo (globals.css):
// en oscuro, más lleno = más claro; en día, más lleno = más oscuro (lo más vacío se acerca al fondo).
const BINS = [
  { max: 0.2, fill: "var(--heat-1)", ink: "var(--heat-ink-1)", label: "0–20%" },
  { max: 0.4, fill: "var(--heat-2)", ink: "var(--heat-ink-2)", label: "20–40%" },
  { max: 0.6, fill: "var(--heat-3)", ink: "var(--heat-ink-3)", label: "40–60%" },
  { max: 0.8, fill: "var(--heat-4)", ink: "var(--heat-ink-4)", label: "60–80%" },
  { max: Infinity, fill: "var(--heat-5)", ink: "var(--heat-ink-5)", label: "80–100%" },
];
const CLOSED = { fill: "var(--heat-closed)", ink: "var(--heat-closed-ink)" };

const binFor = (occupancy: number) => BINS.find((bin) => occupancy <= bin.max) ?? BINS[BINS.length - 1]!;

/**
 * Ocupación por día × hora como tabla real (es su propia vista de datos accesible).
 * Gris con "—" = cerrado; dorado = abierto, más contraste con la tarjeta = más lleno.
 */
export function OccupancyHeatmap({ rows }: { rows: WeekdayHourRow[] }) {
  const open = rows.filter((row) => row.available_minutes > 0);
  if (open.length === 0) {
    return <p className="text-sm text-muted-foreground">Define tus horarios de atención para ver la ocupación.</p>;
  }
  const hours = open.map((row) => row.hour);
  const first = Math.min(...hours);
  const last = Math.max(...hours);
  const lookup = new Map(rows.map((row) => [`${row.weekday}-${row.hour}`, row]));

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0.5 text-[11px] tabular-nums">
          <caption className="sr-only">Porcentaje de minutos ocupados sobre minutos disponibles, por día y hora</caption>
          <thead>
            <tr>
              <th scope="col" className="w-10 font-normal text-muted-foreground">
                <span className="sr-only">Hora</span>
              </th>
              {WEEKDAY_DISPLAY_ORDER.map((weekday) => (
                <th key={weekday} scope="col" className="pb-1 font-medium text-muted-foreground">
                  {WEEKDAYS[weekday].slice(0, 3)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: last - first + 1 }, (_, index) => first + index).map((hour) => (
              <tr key={hour}>
                <th scope="row" className="pr-1 text-right font-normal text-muted-foreground">
                  {hour}:00
                </th>
                {WEEKDAY_DISPLAY_ORDER.map((weekday) => {
                  const row = lookup.get(`${weekday}-${hour}`);
                  const availableHours = (row?.available_minutes ?? 0) / 60;
                  if (!row || row.available_minutes === 0) {
                    return (
                      <td key={weekday} className="h-7 rounded text-center" style={{ background: CLOSED.fill, color: CLOSED.ink }} title={`${WEEKDAYS[weekday]} ${hour}:00 · cerrado`}>
                        —
                      </td>
                    );
                  }
                  const occupancy = row.booked_minutes / row.available_minutes;
                  const bin = binFor(occupancy);
                  return (
                    <td
                      key={weekday}
                      className="h-7 rounded text-center font-medium"
                      style={{ background: bin.fill, color: bin.ink }}
                      title={`${WEEKDAYS[weekday]} ${hour}:00 · ${Math.round(occupancy * 100)}% ocupado (${(row.booked_minutes / 60).toFixed(1)} h de ${availableHours.toFixed(1)} h)`}
                    >
                      {Math.round(occupancy * 100)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" aria-label="Leyenda">
        {BINS.map((bin) => (
          <li key={bin.label} className="flex items-center gap-1">
            <span className="inline-block size-3 rounded-sm" style={{ background: bin.fill }} aria-hidden />
            {bin.label}
          </li>
        ))}
        <li className="flex items-center gap-1">
          <span className="inline-block size-3 rounded-sm" style={{ background: CLOSED.fill }} aria-hidden />
          Cerrado
        </li>
      </ul>
    </div>
  );
}
