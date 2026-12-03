"use client";

import { useOptimistic, useTransition } from "react";

import { Switch } from "@/components/ui/switch";
import { handleActionResult } from "@/lib/forms";

import { setMlEnabledAction } from "./actions";

export function MlSwitch({ id, enabled }: { id: string; enabled: boolean }) {
  const [isPending, startTransition] = useTransition();
  const [checked, setChecked] = useOptimistic(enabled);
  return (
    <Switch
      id={id}
      checked={checked}
      disabled={isPending}
      onCheckedChange={(next) =>
        startTransition(async () => {
          setChecked(next);
          handleActionResult(await setMlEnabledAction({ enabled: next }));
        })
      }
    />
  );
}
