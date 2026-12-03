import type { NextConfig } from "next";

// Sin script-src/connect-src: Turnstile (challenges.cloudflare.com) y Supabase
// (API y fotos firmadas) cargan desde otros dominios, y restringirlos exigiría
// nonces en cada página. Lo que sí se cierra no rompe nada: incrustar la app en
// otro sitio (clickjacking), cambiar la base de las URLs y enviar formularios fuera.
const CONTENT_SECURITY_POLICY = "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  // Solo desarrollo: permite abrir `npm run dev` desde el celular en la red local
  // (Wi-Fi de la casa o hotspot del iPhone). No afecta al build de producción.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.20.10.*"],
  logging: {
    // En desarrollo Next registra los argumentos de cada Server Action, lo que
    // escribiría contraseñas y datos personales de clientes en el log.
    serverFunctions: false,
  },
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // El link de la cita es la credencial: que nunca viaje como Referer.
      { source: "/cita/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
};

export default nextConfig;
