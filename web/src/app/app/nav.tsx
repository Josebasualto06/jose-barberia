"use client";

import { CalendarDaysIcon, ChartColumnIcon, HouseIcon, SettingsIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

// Ordenadas por frecuencia de uso diario. La configuración vive bajo "Ajustes".
const LINKS = [
  { href: "/app", label: "Hoy", icon: HouseIcon, matches: [] as string[] },
  { href: "/app/agenda", label: "Agenda", icon: CalendarDaysIcon, matches: ["/app/espera"] },
  { href: "/app/clientes", label: "Clientes", icon: UsersIcon, matches: [] as string[] },
  { href: "/app/estadisticas", label: "Números", icon: ChartColumnIcon, matches: [] as string[] },
  {
    href: "/app/ajustes",
    label: "Ajustes",
    icon: SettingsIcon,
    matches: ["/app/negocio", "/app/horarios", "/app/bloqueos", "/app/servicios", "/app/privacidad"],
  },
];

/** Citas por confirmar (reservas o cambios de hora desde la web): globo en "Hoy". */
function Badge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      className={cn("inline-flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white tabular-nums", className)}
      aria-label={`${count} cita${count === 1 ? "" : "s"} por confirmar`}
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}

function isActive(pathname: string, href: string, matches: string[]) {
  if (href === "/app") return pathname === "/app";
  return [href, ...matches].some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Barra superior en escritorio. */
export function TopNav({ pendingToday = 0 }: { pendingToday?: number }) {
  const pathname = usePathname();
  return (
    <nav className="hidden gap-1 md:flex" aria-label="Secciones">
      {LINKS.map(({ href, label, matches }) => {
        const active = isActive(pathname, href, matches);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              active && "bg-muted font-medium text-foreground",
            )}
          >
            {label}
            {href === "/app" && <Badge count={pendingToday} className="ml-1" />}
          </Link>
        );
      })}
    </nav>
  );
}

/** Barra inferior en el celular, al alcance del pulgar. */
export function BottomNav({ pendingToday = 0 }: { pendingToday?: number }) {
  const pathname = usePathname();
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 flex border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
      aria-label="Secciones"
    >
      {LINKS.map(({ href, label, icon: Icon, matches }) => {
        const active = isActive(pathname, href, matches);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] text-muted-foreground",
              active && "font-medium text-foreground",
            )}
          >
            <span className="relative">
              <Icon className="size-5" aria-hidden />
              {href === "/app" && <Badge count={pendingToday} className="absolute -top-1.5 -right-2.5" />}
            </span>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
