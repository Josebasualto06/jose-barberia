import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <h1 className="title-display text-[40px] text-marfil">No encontrado</h1>
      <p className="text-sm text-muted-foreground">Lo que buscas no existe o fue eliminado.</p>
      <Link href="/app" className={buttonVariants()}>
        Volver al inicio
      </Link>
    </div>
  );
}
