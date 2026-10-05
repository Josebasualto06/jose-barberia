import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  logging: {
    // En desarrollo Next registra los argumentos de cada Server Action, lo que
    // escribiría contraseñas y datos personales de clientes en el log.
    serverFunctions: false,
  },
};

export default nextConfig;
