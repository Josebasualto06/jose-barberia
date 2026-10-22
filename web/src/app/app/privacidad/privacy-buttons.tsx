"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { handleActionResult } from "@/lib/forms";

import { anonymizeInactiveClientsAction, resolvePrivacyRequestAction, signOutEverywhereAction } from "./actions";

export function AnonymizeInactiveButton({ count, years }: { count: number; years: number }) {
  const [isPending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="destructive"
      className="h-10 self-start"
      disabled={isPending}
      onClick={() => {
        if (!confirm(`¿Anonimizar a ${count} cliente${count === 1 ? "" : "s"} con más de ${years} años sin venir? Se borran nombre, teléfono, notas y foto. No se puede deshacer.`)) return;
        startTransition(async () => {
          handleActionResult(await anonymizeInactiveClientsAction());
        });
      }}
    >
      {isPending ? "Anonimizando..." : `Anonimizar ${count}`}
    </Button>
  );
}

export function ResolveRequest({ id }: { id: string }) {
  const [notes, setNotes] = useState("");
  const [isPending, startTransition] = useTransition();
  const resolve = (status: "resuelta" | "rechazada") =>
    startTransition(async () => {
      handleActionResult(await resolvePrivacyRequestAction({ id, status, notes }));
    });

  return (
    <div className="flex flex-col gap-2">
      <Input
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        placeholder="Qué respondiste (opcional)"
        aria-label="Respuesta"
        maxLength={500}
        className="h-10"
      />
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" className="h-10" disabled={isPending} onClick={() => resolve("resuelta")}>
          Resuelta
        </Button>
        <Button type="button" variant="outline" className="h-10" disabled={isPending} onClick={() => resolve("rechazada")}>
          Rechazada
        </Button>
      </div>
    </div>
  );
}

export function SignOutEverywhereButton() {
  const [isPending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      className="h-10 self-start"
      disabled={isPending}
      onClick={() => {
        if (!confirm("Se cerrará tu sesión en todos tus dispositivos (también en este). ¿Continuar?")) return;
        startTransition(() => signOutEverywhereAction());
      }}
    >
      {isPending ? "Cerrando..." : "Cerrar sesión en todos los dispositivos"}
    </Button>
  );
}
