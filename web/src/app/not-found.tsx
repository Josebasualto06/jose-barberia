import { PublicShell } from "@/components/public-shell";

export default function NotFound() {
  return (
    <PublicShell>
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <h1 className="title-display text-[44px] text-marfil">Página no encontrada</h1>
        <p className="text-[15px] text-arena">Revisa que el link esté completo o pídele uno nuevo a tu barbería.</p>
      </div>
    </PublicShell>
  );
}
