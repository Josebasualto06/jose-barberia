import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Solo desarrollo: permite abrir `npm run dev` desde el celular en la red local
  // (Wi-Fi de la casa o hotspot del iPhone). No afecta al build de producción.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.20.10.*"],
  logging: {
    // En desarrollo Next registra los argumentos de cada Server Action, lo que
    // escribiría contraseñas y datos personales de clientes en el log.
    serverFunctions: false,
  },
};

export default nextConfig;
