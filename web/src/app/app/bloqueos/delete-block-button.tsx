"use client";

import { Trash2Icon } from "lucide-react";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import { handleActionResult } from "@/lib/forms";

import { deleteTimeBlock } from "./actions";

export function DeleteBlockButton({ id }: { id: string }) {
  const [isPending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label="Eliminar bloqueo"
      disabled={isPending}
      onClick={() => {
        if (!confirm("¿Eliminar este bloqueo?")) return;
        startTransition(async () => {
          handleActionResult(await deleteTimeBlock(id));
        });
      }}
    >
      <Trash2Icon />
    </Button>
  );
}
