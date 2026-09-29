import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import type { Database } from "./database.types";

/**
 * Cliente de Supabase para Server Components / Server Actions / Route Handlers.
 * Usa la anon key: queda sujeto a RLS igual que el cliente de browser.
 * NUNCA usar este archivo para crear un cliente con la service_role key.
 */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Se llama desde un Server Component sin permiso de escritura de cookies;
            // el middleware se encarga de refrescar la sesión en ese caso.
          }
        },
      },
    },
  );
}
