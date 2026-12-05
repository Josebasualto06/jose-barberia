import { LogOutIcon } from "lucide-react";
import Link from "next/link";

import { Wordmark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { countPendingWebBookings } from "@/lib/pending-messages";
import { getTheme } from "@/lib/theme-server";

import { logout } from "../(auth)/actions";
import { BottomNav, TopNav } from "./nav";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const { supabase } = await requireBarber();
  const [barber, webPending, theme] = await Promise.all([getBarber(), countPendingWebBookings(supabase, new Date()), getTheme()]);
  const business = barber.business_name || "Mi barbería";

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-linea bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between gap-4 px-4">
          <Link href="/app" title={business} className="shrink-0 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <Wordmark compact />
          </Link>
          <TopNav pendingToday={webPending} />
          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <form action={logout}>
              <Button type="submit" variant="outline" aria-label="Cerrar sesión" className="size-11 rounded-full text-dorado sm:w-auto sm:px-4">
                <LogOutIcon strokeWidth={1.7} />
                <span className="hidden sm:inline">Salir</span>
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-6 pb-28 md:pb-10">{children}</main>
      <BottomNav pendingToday={webPending} />
      <Toaster position="top-center" richColors theme={theme === "dia" ? "light" : "dark"} />
    </div>
  );
}
