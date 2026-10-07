"use client";

import { useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

const subscribe = () => () => {};

/** true solo después de hidratar (en el servidor y en el primer render, false). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

/**
 * Deshabilita los controles hasta que React hidrata la página. Sin esto, lo que
 * el usuario toque antes (red lenta en el celular) se revierte en silencio a los
 * valores iniciales del formulario.
 */
export function FormFieldset({ className, disabled, ...props }: React.ComponentProps<"fieldset">) {
  const hydrated = useHydrated();
  return (
    <fieldset
      {...props}
      disabled={!hydrated || disabled}
      aria-busy={!hydrated}
      className={cn("m-0 min-w-0 border-0 p-0", className)}
    />
  );
}
