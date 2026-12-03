import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Todo excepto assets estáticos, imágenes optimizadas y las rutas para máquinas
    // (cron y health no usan sesión: refrescarla sería una llamada a Auth sin sentido).
    "/((?!_next/static|_next/image|favicon.ico|api/cron/|api/health|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
