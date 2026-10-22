import { CalendarOffIcon, ChevronRightIcon, ClockIcon, ScissorsIcon, ShieldCheckIcon, StoreIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Card } from "@/components/ui/card";

import { PageHeader } from "../page-header";

export const metadata: Metadata = { title: "Ajustes · JB Barbería" };

const SECTIONS = [
  { href: "/app/servicios", icon: ScissorsIcon, title: "Servicios", description: "Precios y duración de cada servicio." },
  { href: "/app/horarios", icon: ClockIcon, title: "Horarios", description: "Días y horas en que atiendes." },
  { href: "/app/bloqueos", icon: CalendarOffIcon, title: "Bloqueos", description: "Vacaciones, trámites y días libres." },
  { href: "/app/negocio", icon: StoreIcon, title: "Negocio", description: "Datos, link de reservas y reglas de agenda." },
  { href: "/app/privacidad", icon: ShieldCheckIcon, title: "Privacidad", description: "Solicitudes de tus clientes, plazo de conservación y filtraciones." },
];

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Ajustes" />
      <Card className="py-0">
        <ul className="divide-y">
          {SECTIONS.map(({ href, icon: Icon, title, description }) => (
            <li key={href}>
              <Link href={href} className="flex items-center gap-3 px-4 py-4 hover:bg-muted/50">
                <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{title}</p>
                  <p className="text-sm text-muted-foreground">{description}</p>
                </div>
                <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
