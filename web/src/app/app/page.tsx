import { CheckCircle2Icon, CircleIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";

export const metadata: Metadata = { title: "Inicio · JB Barbería" };

const PROVISIONAL_SLUG = /^barberia-[0-9a-f]{12}$/;

export default async function AppHomePage() {
  const { supabase } = await requireBarber();
  const barber = await getBarber();

  const [services, hours] = await Promise.all([
    supabase.from("services").select("id", { count: "exact", head: true }).eq("active", true),
    supabase.from("business_hours").select("id", { count: "exact", head: true }),
  ]);

  const steps = [
    { done: (services.count ?? 0) > 0, label: "Crea al menos un servicio activo", href: "/app/servicios" },
    { done: (hours.count ?? 0) > 0, label: "Define tus horarios de atención", href: "/app/horarios" },
    { done: !PROVISIONAL_SLUG.test(barber.slug), label: "Personaliza tu link de reservas", href: "/app/negocio" },
    { done: Boolean(barber.whatsapp_phone), label: "Agrega tu WhatsApp", href: "/app/negocio" },
  ];
  const pending = steps.filter((step) => !step.done).length;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-muted-foreground">Hola,</p>
        <h1 className="text-2xl font-semibold tracking-tight">{barber.full_name || "barbero"}</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{pending === 0 ? "Todo listo" : "Configura tu barbería"}</CardTitle>
          <CardDescription>
            {pending === 0
              ? "Tu negocio está configurado. La agenda y las reservas online llegan en las próximas fases."
              : `Te ${pending === 1 ? "falta 1 paso" : `faltan ${pending} pasos`} para poder recibir reservas.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col divide-y">
            {steps.map((step) => (
              <li key={step.label}>
                <Link href={step.href} className="flex items-center gap-3 py-3 text-sm hover:underline">
                  {step.done ? (
                    <CheckCircle2Icon className="size-5 shrink-0 text-emerald-600" aria-label="Listo" />
                  ) : (
                    <CircleIcon className="size-5 shrink-0 text-muted-foreground" aria-label="Pendiente" />
                  )}
                  <span className={step.done ? "text-muted-foreground line-through" : ""}>{step.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tu link de reservas</CardTitle>
          <CardDescription>
            <code className="font-mono text-foreground">/reservar/{barber.slug}</code> — se activa en la Fase 5.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
