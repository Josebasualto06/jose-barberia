import type { Database } from "@/lib/supabase/database.types";

export type AppointmentStatus = "pendiente" | "confirmada" | "completada" | "cancelada" | "no_show";

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  pendiente: "Pendiente",
  confirmada: "Confirmada",
  completada: "Completada",
  cancelada: "Cancelada",
  no_show: "No asistió",
};

export function statusLabel(status: Database["public"]["Tables"]["appointments"]["Row"]["status"]): string {
  return STATUS_LABELS[status as AppointmentStatus] ?? status;
}

type VisitLike = { status: string; starts_at: string; price_charged: number | null };

/** Resumen de un cliente a partir de sus citas. */
export function summarizeVisits(appointments: VisitLike[]) {
  const completed = appointments.filter((appointment) => appointment.status === "completada");
  return {
    visits: completed.length,
    totalSpent: completed.reduce((sum, appointment) => sum + (appointment.price_charged ?? 0), 0),
    lastVisit: completed.map((appointment) => appointment.starts_at).sort().at(-1) ?? null,
    noShows: appointments.filter((appointment) => appointment.status === "no_show").length,
  };
}
