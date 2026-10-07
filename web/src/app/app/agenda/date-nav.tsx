"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Props = { date: string; today: string; view: "dia" | "semana"; previous: string; next: string };

const href = (date: string, view: string) => `/app/agenda?fecha=${date}${view === "semana" ? "&vista=semana" : ""}`;

export function DateNav({ date, today, view, previous, next }: Props) {
  const router = useRouter();
  return (
    <div className="mb-4 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Link href={href(previous, view)} aria-label="Anterior" className={buttonVariants({ variant: "outline", size: "icon", className: "size-10" })}>
          <ChevronLeftIcon />
        </Link>
        <Input
          type="date"
          value={date}
          aria-label="Ir a fecha"
          className="h-10 flex-1"
          onChange={(event) => event.target.value && router.push(href(event.target.value, view))}
        />
        <Link href={href(next, view)} aria-label="Siguiente" className={buttonVariants({ variant: "outline", size: "icon", className: "size-10" })}>
          <ChevronRightIcon />
        </Link>
      </div>
      <div className="flex items-center gap-2">
        <div className="inline-flex rounded-lg border p-0.5" role="group" aria-label="Vista">
          {(["dia", "semana"] as const).map((option) => (
            <Link
              key={option}
              href={href(date, option)}
              aria-current={view === option ? "page" : undefined}
              className={cn("rounded-md px-3 py-1.5 text-sm", view === option ? "bg-muted font-medium" : "text-muted-foreground")}
            >
              {option === "dia" ? "Día" : "Semana"}
            </Link>
          ))}
        </div>
        {date !== today && (
          <Link href={href(today, view)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            Hoy
          </Link>
        )}
      </div>
    </div>
  );
}
