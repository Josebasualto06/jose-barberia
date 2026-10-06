import { LogOutIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { getBarber } from "@/lib/auth/require-barber";

import { logout } from "../(auth)/actions";
import { BottomNav, TopNav } from "./nav";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const barber = await getBarber();

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between gap-4 px-4">
          <span className="truncate font-semibold">{barber.business_name || "Mi barbería"}</span>
          <TopNav />
          <form action={logout}>
            <Button type="submit" variant="ghost" size="sm" aria-label="Cerrar sesión">
              <LogOutIcon />
              <span className="hidden sm:inline">Salir</span>
            </Button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-6 pb-24 md:pb-10">{children}</main>
      <BottomNav />
      <Toaster position="top-center" richColors />
    </div>
  );
}
