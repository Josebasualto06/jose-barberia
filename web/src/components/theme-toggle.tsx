"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useRouter } from "next/navigation";

import { THEME_COLOR, THEME_COOKIE, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Cambia entre modo oscuro y modo día en este dispositivo. El ícono y la etiqueta salen del CSS
 * (variante `dark:`), así el servidor no necesita saber el tema para pintar el botón.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const router = useRouter();

  const toggle = () => {
    const theme: Theme = document.documentElement.classList.toggle("dark") ? "oscuro" : "dia";
    document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[theme]);
    // El cambio ya se ve; esto pone al día lo que pinta el servidor (avisos del panel, <html>).
    router.refresh();
  };

  return (
    <button
      type="button"
      onClick={toggle}
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-input bg-card text-dorado transition-colors outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      <SunIcon className="hidden size-5 dark:block" strokeWidth={1.7} aria-hidden />
      <MoonIcon className="size-5 dark:hidden" strokeWidth={1.7} aria-hidden />
      <span className="sr-only dark:hidden">Cambiar a modo oscuro</span>
      <span className="sr-only hidden dark:inline">Cambiar a modo día</span>
    </button>
  );
}
