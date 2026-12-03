import Link from "next/link";

import { PUBLIC_OUTLINE } from "@/components/public-shell";
import { buttonVariants } from "@/components/ui/button";
import { formatLocalDate } from "@/lib/time";
import { cn } from "@/lib/utils";

/** Días con horas libres, como links (la selección vive en la URL: funciona sin JavaScript). */
export function DayGrid({ days, selected, hrefFor }: { days: string[]; selected?: string; hrefFor: (day: string) => string }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {days.map((day) => (
        <Link
          key={day}
          href={hrefFor(day)}
          aria-current={day === selected ? "date" : undefined}
          className={cn(buttonVariants({ variant: day === selected ? "default" : "outline" }), "h-12 flex-col gap-0", day !== selected && PUBLIC_OUTLINE)}
        >
          <span className="text-xs font-normal capitalize">{formatLocalDate(day, { weekday: "short" })}</span>
          <span>{formatLocalDate(day, { day: "numeric", month: "short" })}</span>
        </Link>
      ))}
    </div>
  );
}

export function TimeGrid({ times, selected, hrefFor }: { times: string[]; selected?: string; hrefFor: (time: string) => string }) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {times.map((time) => (
        <Link
          key={time}
          href={hrefFor(time)}
          aria-current={time === selected ? "time" : undefined}
          className={cn(buttonVariants({ variant: time === selected ? "default" : "outline" }), "h-10 tabular-nums", time !== selected && PUBLIC_OUTLINE)}
        >
          {time}
        </Link>
      ))}
    </div>
  );
}
