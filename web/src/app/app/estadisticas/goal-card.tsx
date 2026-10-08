"use client";

import { useState, useTransition } from "react";

import { FormFieldset } from "@/components/form-fieldset";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { GoalProgress } from "@/lib/business-metrics";
import { handleActionResult } from "@/lib/forms";
import { formatCLP, formatThousands } from "@/lib/money";

import { setMonthlyGoalAction } from "./actions";

const STATUS_TEXT: Record<GoalProgress["status"], (goal: GoalProgress) => string> = {
  lograda: () => "¡Meta lograda! Todo lo que entre de aquí en adelante es extra.",
  cubierta: (goal) => `Con lo que ya tienes agendado (${formatCLP(goal.booked)}) alcanzas la meta, si todos llegan.`,
  "a-buen-ritmo": (goal) =>
    `Te faltan ${formatCLP(goal.gapAfterBooked)} además de lo agendado: unos ${formatCLP(Math.round(goal.neededPerOpenDay / 1000) * 1000)} por día de atención. Tu promedio es ${formatCLP(Math.round((goal.averagePerOpenDay ?? 0) / 1000) * 1000)}: vas a buen ritmo.`,
  "bajo-el-ritmo": (goal) =>
    `Te faltan ${formatCLP(goal.gapAfterBooked)} además de lo agendado: unos ${formatCLP(Math.round(goal.neededPerOpenDay / 1000) * 1000)} por día de atención${goal.averagePerOpenDay !== null ? `, más que tu promedio de ${formatCLP(Math.round(goal.averagePerOpenDay / 1000) * 1000)}` : ""}. Llena tus horas flojas o escribe a tus clientes por volver.`,
  "sin-dias": (goal) => `No quedan días de atención este mes; quedaste a ${formatCLP(goal.gapAfterBooked)} de la meta.`,
};

function GoalForm({ initial, onDone }: { initial: number | null; onDone?: () => void }) {
  const [value, setValue] = useState(initial ? formatThousands(initial) : "");
  const [isPending, startTransition] = useTransition();
  return (
    <form
      className="flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          if (handleActionResult(await setMonthlyGoalAction({ goal: value }))) onDone?.();
        });
      }}
    >
      <FormFieldset className="flex flex-1 gap-2">
        <Input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          inputMode="numeric"
          placeholder="2.000.000"
          aria-label="Meta de ingresos del mes"
          className="h-10 flex-1"
        />
        <Button type="submit" className="h-10" disabled={isPending}>
          {isPending ? "Guardando..." : "Guardar"}
        </Button>
      </FormFieldset>
    </form>
  );
}

export function GoalCard({ goal, monthRevenue }: { goal: GoalProgress | null; monthRevenue: number }) {
  const [editing, setEditing] = useState(false);

  if (!goal) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Meta del mes</CardTitle>
          <CardDescription>Define cuánto quieres facturar al mes y te diremos cuánto te falta por día.</CardDescription>
        </CardHeader>
        <CardContent>
          <GoalForm initial={null} />
        </CardContent>
      </Card>
    );
  }

  const percent = Math.min(goal.progress, 1);
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div>
          <CardTitle>Meta del mes: {formatCLP(goal.goal)}</CardTitle>
          <CardDescription>
            Llevas {formatCLP(monthRevenue)} ({Math.round(goal.progress * 100)}%) · quedan {goal.remainingOpenDays} día
            {goal.remainingOpenDays === 1 ? "" : "s"} de atención
          </CardDescription>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditing((value) => !value)}>
          {editing ? "Cerrar" : "Cambiar"}
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div
          className="h-3 w-full overflow-hidden rounded-full bg-[#cde2fb]"
          role="progressbar"
          aria-valuenow={Math.round(goal.progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Avance de la meta"
        >
          <div className="h-full rounded-full bg-[#2a78d6]" style={{ width: `${percent * 100}%` }} />
        </div>
        <p className="text-sm text-muted-foreground">{STATUS_TEXT[goal.status](goal)}</p>
        {editing && <GoalForm initial={goal.goal} onDone={() => setEditing(false)} />}
      </CardContent>
    </Card>
  );
}
