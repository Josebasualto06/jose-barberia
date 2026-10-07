"use client";

import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import type { AppointmentStatus } from "@/lib/appointments";
import { handleActionResult } from "@/lib/forms";

import { updateAppointmentStatusAction } from "../actions";

type Action = { status: AppointmentStatus; label: string; variant: "default" | "outline" | "destructive"; confirm?: string };

const ACTIONS: Record<AppointmentStatus, Action[]> = {
  pendiente: [
    { status: "confirmada", label: "Confirmar", variant: "default" },
    { status: "cancelada", label: "Cancelar", variant: "destructive", confirm: "¿Cancelar esta cita? La hora queda libre." },
  ],
  confirmada: [
    { status: "completada", label: "Completar", variant: "default" },
    { status: "no_show", label: "No asistió", variant: "outline", confirm: "¿Marcar que el cliente no asistió?" },
    { status: "cancelada", label: "Cancelar", variant: "destructive", confirm: "¿Cancelar esta cita? La hora queda libre." },
  ],
  completada: [{ status: "confirmada", label: "Deshacer completada", variant: "outline" }],
  cancelada: [{ status: "confirmada", label: "Reactivar", variant: "outline" }],
  no_show: [{ status: "completada", label: "Sí asistió", variant: "outline" }],
};

export function StatusActions({ id, status }: { id: string; status: AppointmentStatus }) {
  const [isPending, startTransition] = useTransition();
  return (
    <div className="flex flex-wrap gap-2">
      {ACTIONS[status].map((action) => (
        <Button
          key={action.status}
          type="button"
          variant={action.variant}
          className="h-10"
          disabled={isPending}
          onClick={() => {
            if (action.confirm && !confirm(action.confirm)) return;
            startTransition(async () => {
              handleActionResult(await updateAppointmentStatusAction(id, action.status));
            });
          }}
        >
          {action.label}
        </Button>
      ))}
    </div>
  );
}
