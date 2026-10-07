import Link from "next/link";

import type { AgendaAppointment } from "@/lib/agenda";
import { formatCLP } from "@/lib/money";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";

import { StatusBadge } from "./status-badge";

const MINUTE = 60_000;

/** Fin del servicio (sin el descanso): es lo que le importa ver al barbero. */
function serviceEnd(appointment: AgendaAppointment): Date {
  const duration = appointment.services?.duration_minutes ?? 0;
  return new Date(new Date(appointment.starts_at).getTime() + duration * MINUTE);
}

export function AppointmentCard({ appointment, timeZone }: { appointment: AgendaAppointment; timeZone: string }) {
  const inactive = appointment.status === "cancelada" || appointment.status === "no_show";
  return (
    <Link
      href={`/app/agenda/${appointment.id}`}
      className={cn(
        "flex items-center gap-3 rounded-xl border bg-card px-3 py-3 transition-colors hover:bg-muted/50",
        inactive && "opacity-60",
      )}
    >
      <div className="w-14 shrink-0 text-center">
        <p className="font-semibold tabular-nums">{formatTime(appointment.starts_at, timeZone)}</p>
        <p className="text-xs text-muted-foreground tabular-nums">{formatTime(serviceEnd(appointment), timeZone)}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{appointment.clients?.full_name ?? "Cliente"}</p>
        <p className="truncate text-sm text-muted-foreground">
          {appointment.services?.name ?? "Servicio"}
          {appointment.price_charged !== null && ` · ${formatCLP(appointment.price_charged)}`}
          {appointment.source === "public" && " · web"}
        </p>
      </div>
      <StatusBadge status={appointment.status} />
    </Link>
  );
}
