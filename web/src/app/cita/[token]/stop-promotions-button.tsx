"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";

import { stopPromotionsAction } from "./actions";

export function StopPromotionsButton({ token, businessName }: { token: string; businessName: string }) {
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (message) return <p className="text-center text-xs text-muted-foreground" role="status">{message}</p>;
  return (
    <Button
      type="button"
      variant="link"
      className="h-auto self-center text-xs text-muted-foreground"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const result = await stopPromotionsAction(token);
          setMessage(result.ok ? (result.message ?? "Listo.") : result.error);
        })
      }
    >
      No quiero recibir promociones de {businessName}
    </Button>
  );
}
