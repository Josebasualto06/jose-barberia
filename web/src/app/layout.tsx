import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

import { THEME_COLOR } from "@/lib/theme";
import { getTheme } from "@/lib/theme-server";
import { cn } from "@/lib/utils";

// Fuentes guardadas en el repo (src/app/fonts: subset latino variable de Google Fonts, licencia OFL).
// No se usa next/font/google: Turbopack falla al compilar cuando Google responde con links
// /l/font?kit=…&… (vercel/next.js#99114), y un build que depende de la red rompe deploys al azar.
// Se sirven desde nuestro dominio: el navegador del cliente no consulta a Google (ni le entrega su IP).
const montserrat = localFont({
  src: "./fonts/Montserrat-latin.woff2",
  variable: "--font-montserrat",
  weight: "400 600",
});

// "Big Shoulders Display" hoy es "Big Shoulders" con eje de tamaño óptico: el corte Display es opsz 72.
const bigShoulders = localFont({
  src: "./fonts/BigShoulders-latin.woff2",
  variable: "--font-big-shoulders",
  weight: "100 900",
});

// Solo para el monograma "JB" y la portada.
const bodoniModa = localFont({
  src: "./fonts/BodoniModa-latin.woff2",
  variable: "--font-bodoni-moda",
  weight: "400 900",
  adjustFontFallback: "Times New Roman",
});

export const metadata: Metadata = {
  title: "JB.Barber",
  description: "Agenda, clientes y reservas para tu barbería.",
  appleWebApp: { title: "JB.Barber", statusBarStyle: "black" },
};

export async function generateViewport(): Promise<Viewport> {
  const theme = await getTheme();
  return { themeColor: THEME_COLOR[theme], colorScheme: theme === "dia" ? "light" : "dark" };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const theme = await getTheme();
  return (
    <html
      lang="es-CL"
      className={cn(theme === "oscuro" && "dark", montserrat.variable, bigShoulders.variable, bodoniModa.variable, "h-full antialiased")}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
