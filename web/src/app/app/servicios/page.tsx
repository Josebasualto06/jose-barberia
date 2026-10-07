import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireBarber } from "@/lib/auth/require-barber";
import { formatCLP, formatThousands } from "@/lib/money";

import { PageHeader } from "../page-header";
import { ServiceForm } from "./service-form";

export const metadata: Metadata = { title: "Servicios · JB Barbería" };

export default async function ServicesPage() {
  const { supabase } = await requireBarber();
  const { data: services, error } = await supabase
    .from("services")
    .select("id, name, price, duration_minutes, active")
    .order("active", { ascending: false })
    .order("name");
  if (error) throw new Error("No se pudieron cargar los servicios.");

  return (
    <>
      <PageHeader back={{ href: "/app/ajustes", label: "Ajustes" }} title="Servicios" description="Lo que ofreces, cuánto cuesta y cuánto dura." />
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Nuevo servicio</CardTitle>
            <CardDescription>La duración define cuánto tiempo ocupa la cita en tu agenda.</CardDescription>
          </CardHeader>
          <CardContent>
            <ServiceForm />
          </CardContent>
        </Card>

        {services.map((service) => (
          <Card key={service.id} size="sm" className={service.active ? "" : "opacity-70"}>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="truncate">{service.name}</CardTitle>
              <div className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
                {formatCLP(service.price)} · {service.duration_minutes} min
                {!service.active && <Badge variant="secondary">Inactivo</Badge>}
              </div>
            </CardHeader>
            <CardContent>
              <ServiceForm
                id={service.id}
                defaultValues={{
                  name: service.name,
                  price: formatThousands(service.price),
                  durationMinutes: service.duration_minutes,
                  active: service.active,
                }}
              />
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
