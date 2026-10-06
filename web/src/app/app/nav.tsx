"use client";

import { CalendarOffIcon, ClockIcon, HouseIcon, ScissorsIcon, StoreIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/app", label: "Inicio", icon: HouseIcon },
  { href: "/app/servicios", label: "Servicios", icon: ScissorsIcon },
  { href: "/app/horarios", label: "Horarios", icon: ClockIcon },
  { href: "/app/bloqueos", label: "Bloqueos", icon: CalendarOffIcon },
  { href: "/app/negocio", label: "Negocio", icon: StoreIcon },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/app" ? pathname === "/app" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Barra superior en escritorio. */
export function TopNav() {
  const pathname = usePathname();
  return (
    <nav className="hidden gap-1 md:flex" aria-label="Secciones">
      {LINKS.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={isActive(pathname, href) ? "page" : undefined}
          className={cn(
            "rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
            isActive(pathname, href) && "bg-muted font-medium text-foreground",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** Barra inferior en el celular, al alcance del pulgar. */
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
      aria-label="Secciones"
    >
      {LINKS.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={isActive(pathname, href) ? "page" : undefined}
          className={cn(
            "flex flex-col items-center gap-0.5 py-2 text-[11px] text-muted-foreground",
            isActive(pathname, href) && "font-medium text-foreground",
          )}
        >
          <Icon className="size-5" aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}
