"use client";

import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import { handleActionResult } from "@/lib/forms";

import { deleteClientAction } from "../actions";

export function DeleteClientButton({ clientId, name }: { clientId: string; name: string }) {
  const [isPending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="destructive"
      disabled={isPending}
      onClick={() => {
        if (!confirm(`¿Eliminar a ${name}? Esta acción no se puede deshacer.`)) return;
        startTransition(async () => {
          handleActionResult(await deleteClientAction(clientId));
        });
      }}
    >
      {isPending ? "Eliminando..." : "Eliminar cliente"}
    </Button>
  );
}
