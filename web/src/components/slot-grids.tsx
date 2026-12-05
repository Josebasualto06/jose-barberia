import Link from "next/link";

import { formatLocalDate } from "@/lib/time";
import { cn } from "@/lib/utils";

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const part = (date: string, options: Intl.DateTimeFormatOptions) => formatLocalDate(date, options).replace(/\.$/, "");

/** "Vie 11 dic" (resumen del botón "Confirmar"). */
export function formatShortDate(date: string): string {
  return `${capitalize(part(date, { weekday: "short" }))} ${part(date, { day: "numeric" })} ${part(date, { month: "short" })}`;
}

const TILE = "flex items-center justify-center rounded-lg border text-marfil transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const IDLE = "border-linea bg-carbon hover:border-dorado/60";
const SELECTED = "border-primary bg-primary text-primary-foreground hover:bg-dorado-claro";

/**
 * Días con horas libres, agrupados por mes como links (la selección vive en la URL: funciona sin JavaScript).
 * Cuadros de 50×70: día abreviado arriba, número abajo.
 */
export function DayGrid({ days, selected, hrefFor }: { days: string[]; selected?: string; hrefFor: (day: string) => string }) {
  const months = new Map<string, string[]>();
  for (const day of days) {
    const key = day.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), day]);
  }
  return (
    <div className="flex flex-col gap-5">
      {[...months].map(([key, monthDays]) => (
        <div key={key} className="flex flex-col gap-3">
          <h3 className="eyebrow">{formatLocalDate(monthDays[0]!, { month: "long" })}</h3>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(50px,1fr))] gap-2.5">
            {monthDays.map((day) => {
              const active = day === selected;
              return (
                <Link
                  key={day}
                  href={hrefFor(day)}
                  aria-current={active ? "date" : undefined}
                  aria-label={formatLocalDate(day)}
                  className={cn(TILE, "h-[70px] flex-col gap-1", active ? SELECTED : IDLE)}
                >
                  <span className={cn("text-[13px]", active ? "font-semibold" : "text-arena")}>{capitalize(part(day, { weekday: "short" }))}</span>
                  <span className="text-[22px] leading-none font-semibold tabular-nums">{part(day, { day: "numeric" })}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Horas libres en 3 columnas (botones de 46px); la elegida va en dorado. */
export function TimeGrid({ times, selected, hrefFor }: { times: string[]; selected?: string; hrefFor: (time: string) => string }) {
  return (
    <div className="grid grid-cols-3 gap-2.5">
      {times.map((time) => {
        const active = time === selected;
        return (
          <Link
            key={time}
            href={hrefFor(time)}
            aria-current={active ? "time" : undefined}
            className={cn(TILE, "h-[46px] text-[15px] tabular-nums", active ? cn(SELECTED, "font-semibold") : IDLE)}
          >
            {time}
          </Link>
        );
      })}
    </div>
  );
}
