import { type AppointmentStatus, STATUS_LABELS } from "@/lib/appointments";
import { cn } from "@/lib/utils";

const STYLES: Record<AppointmentStatus, string> = {
  pendiente: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  confirmada: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  completada: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  cancelada: "bg-muted text-muted-foreground line-through",
  no_show: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
};

export function StatusBadge({ status }: { status: string }) {
  const known = status in STYLES ? (status as AppointmentStatus) : null;
  return (
    <span className={cn("inline-flex shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", known ? STYLES[known] : "bg-muted")}>
      {known ? STATUS_LABELS[known] : status}
    </span>
  );
}
