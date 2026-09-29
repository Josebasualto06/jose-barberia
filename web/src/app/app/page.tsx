import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";

import { logout } from "../(auth)/actions";

export const metadata: Metadata = { title: "Panel · JB Barbería" };

export default async function AppHomePage() {
  const supabase = await createClient();

  // Defensa en profundidad: el proxy ya redirige, pero cada página verifica.
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims.sub) redirect("/login?next=/app");

  // Sin filtro por id: RLS garantiza que solo vuelve la fila del barbero logueado.
  const { data: barber, error } = await supabase
    .from("barbers")
    .select("full_name, business_name, slug")
    .single();

  if (error || !barber) {
    throw new Error("No se encontró el perfil del barbero para esta cuenta.");
  }

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-10">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">{barber.business_name || "Tu barbería"}</p>
          <h1 className="text-2xl font-semibold">Hola, {barber.full_name || "barbero"}</h1>
        </div>
        <form action={logout}>
          <Button type="submit" variant="outline">
            Cerrar sesión
          </Button>
        </form>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Cuenta lista</CardTitle>
          <CardDescription>
            Tu link público provisional es <code className="font-mono">/reservar/{barber.slug}</code>. Podrás
            personalizarlo en la configuración del negocio (Fase 2).
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Agenda, clientes y servicios llegan en las próximas fases.
        </CardContent>
      </Card>
    </main>
  );
}
