"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

import { reschedulePublicAction } from "../actions";

export function ConfirmReschedule({ token, startsAt }: { token: string; startsAt: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-2">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button
        type="button"
        size="lg"
        className="h-11 w-full"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const result = await reschedulePublicAction({ token, startsAt });
            if (result.ok) return;
            setError(result.error);
            // La hora pudo ocuparse: refrescar las horas libres.
            router.refresh();
          })
        }
      >
        {isPending ? "Cambiando..." : "Cambiar a esta hora"}
      </Button>
    </div>
  );
}
