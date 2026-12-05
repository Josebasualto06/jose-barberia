import Link from "next/link";

import { Wordmark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

/** Botón secundario de la marca sobre las pantallas públicas: borde y texto dorados, fondo transparente. */
export const PUBLIC_OUTLINE =
  "border-dorado bg-transparent text-dorado hover:bg-dorado-oscuro hover:text-dorado dark:border-dorado dark:bg-transparent dark:hover:bg-dorado-oscuro dark:hover:text-dorado-claro";

type Props = {
  children: React.ReactNode;
  privacyHref?: string;
  /** Destino del wordmark (la página de reserva del barbero). */
  homeHref?: string;
  /** Links del encabezado (solo en escritorio). */
  nav?: React.ReactNode;
  /** Ancho de portada (escritorio); por defecto, una columna angosta como en el celular. */
  wide?: boolean;
  /** Deja espacio abajo para una barra fija (el botón "Confirmar" de la reserva). */
  bottomBar?: boolean;
};

/**
 * Marco de las páginas que ven los clientes del barbero (sin sesión ni barra del panel).
 * El aviso de privacidad debe estar siempre a mano (Ley 21.719, art. 14 ter).
 */
export function PublicShell({ children, privacyHref, homeHref, nav, wide = false, bottomBar = false }: Props) {
  return (
    <div className={cn("flex min-h-full flex-1 flex-col", bottomBar && "pb-28")}>
      <header className="border-b border-linea">
        <div className="mx-auto flex h-18 w-full max-w-6xl items-center justify-between gap-6 px-5 md:h-24 md:px-10">
          {homeHref ? (
            <Link href={homeHref} className="rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <Wordmark />
            </Link>
          ) : (
            <Wordmark />
          )}
          <div className="flex items-center gap-6">
            {nav}
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className={cn("mx-auto flex w-full flex-1 flex-col gap-8 px-5 py-8", wide ? "max-w-6xl md:px-10 md:py-14" : "max-w-md")}>
        {children}
      </main>
      {privacyHref && (
        <footer className="border-t border-linea bg-barra">
          <div className="mx-auto flex max-w-6xl justify-center px-5 py-6 text-xs text-arena">
            <a href={privacyHref} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-marfil">
              Aviso de privacidad
            </a>
          </div>
        </footer>
      )}
    </div>
  );
}

/** Encabezado de una pantalla pública: etiqueta dorada, título en mayúsculas y bajada. */
export function PublicTitle({ eyebrow, title, children, back }: { eyebrow?: string; title: string; children?: React.ReactNode; back?: React.ReactNode }) {
  return (
    <header className="flex items-start gap-3">
      {back}
      <div className="flex min-w-0 flex-col gap-2">
        <h1 className="flex flex-col gap-2">
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          <span className="title-display text-[44px] text-marfil">{title}</span>
        </h1>
        {children && <div className="text-[15px] text-arena">{children}</div>}
      </div>
    </header>
  );
}
