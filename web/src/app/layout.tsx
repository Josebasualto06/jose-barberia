import type { Metadata, Viewport } from "next";
import { Big_Shoulders, Bodoni_Moda, Montserrat } from "next/font/google";
import "./globals.css";

// next/font las sirve desde nuestro dominio: el navegador del cliente no consulta a Google
// (ni le entrega su IP), y no hace falta abrir la CSP a fonts.googleapis.com.
const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

// "Big Shoulders Display" hoy es "Big Shoulders" con eje de tamaño óptico: el corte Display es opsz 72.
const bigShoulders = Big_Shoulders({
  variable: "--font-big-shoulders",
  subsets: ["latin"],
  axes: ["opsz"],
});

// Solo para el monograma "JB" y la portada.
const bodoniModa = Bodoni_Moda({
  variable: "--font-bodoni-moda",
  subsets: ["latin"],
  axes: ["opsz"],
});

export const metadata: Metadata = {
  title: "JB.Barber",
  description: "Agenda, clientes y reservas para tu barbería.",
  appleWebApp: { title: "JB.Barber", statusBarStyle: "black" },
};

export const viewport: Viewport = {
  themeColor: "#0f0f0f",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es-CL"
      className={`dark ${montserrat.variable} ${bigShoulders.variable} ${bodoniModa.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
