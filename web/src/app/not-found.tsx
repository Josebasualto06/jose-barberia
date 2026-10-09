import { PublicShell } from "@/components/public-shell";

export default function NotFound() {
  return (
    <PublicShell>
      <div className="flex flex-col items-center gap-2 py-16 text-center">
        <h1 className="text-xl font-semibold">Página no encontrada</h1>
        <p className="text-sm text-muted-foreground">Revisa que el link esté completo o pídele uno nuevo a tu barbería.</p>
      </div>
    </PublicShell>
  );
}
