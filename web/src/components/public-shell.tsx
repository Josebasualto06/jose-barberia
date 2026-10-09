/** Borde de los botones "outline" sobre el fondo gris: el de shadcn casi no se ve ahí. */
export const PUBLIC_OUTLINE = "border-foreground/15 bg-card";

/** Marco de las páginas que ven los clientes del barbero (sin sesión ni barra del panel). */
export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-full flex-1 justify-center bg-muted/40 px-4 py-6">
      <div className="flex w-full max-w-md flex-col gap-5">{children}</div>
    </main>
  );
}
