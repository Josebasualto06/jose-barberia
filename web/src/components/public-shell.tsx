/** Borde de los botones "outline" sobre el fondo gris: el de shadcn casi no se ve ahí. */
export const PUBLIC_OUTLINE = "border-foreground/15 bg-card";

/**
 * Marco de las páginas que ven los clientes del barbero (sin sesión ni barra del panel).
 * El aviso de privacidad debe estar siempre a mano (Ley 21.719, art. 14 ter).
 */
export function PublicShell({ children, privacyHref }: { children: React.ReactNode; privacyHref?: string }) {
  return (
    <main className="flex min-h-full flex-1 justify-center bg-muted/40 px-4 py-6">
      <div className="flex w-full max-w-md flex-col gap-5">
        {children}
        {privacyHref && (
          <footer className="pt-4 text-center text-xs text-muted-foreground">
            <a href={privacyHref} className="underline underline-offset-2">
              Aviso de privacidad
            </a>
          </footer>
        )}
      </div>
    </main>
  );
}
