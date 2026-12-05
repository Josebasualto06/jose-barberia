"use client";

import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <h1 className="title-display text-[40px] text-marfil">Algo salió mal</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        No pudimos cargar esta sección. Revisa tu conexión e intenta de nuevo.
        {error.digest && <span className="mt-2 block font-mono text-xs">Código: {error.digest}</span>}
      </p>
      <Button onClick={reset}>Reintentar</Button>
    </div>
  );
}
