"use client";

import { useState, useTransition } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

import { cancelPublicAppointmentAction } from "./actions";

export function CancelButton({ token }: { token: string }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!confirming) {
    return (
      <Button type="button" variant="ghost" className="h-11 text-destructive" onClick={() => setConfirming(true)}>
        Cancelar mi hora
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <p className="text-sm">¿Seguro que quieres cancelar? La hora quedará libre para otra persona.</p>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className="h-10" disabled={isPending} onClick={() => setConfirming(false)}>
          No, mantener
        </Button>
        <Button
          type="button"
          variant="destructive"
          className="h-10"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              const result = await cancelPublicAppointmentAction(token);
              if (!result.ok) setError(result.error);
            })
          }
        >
          {isPending ? "Cancelando..." : "Sí, cancelar"}
        </Button>
      </div>
    </div>
  );
}
