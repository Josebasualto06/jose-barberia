import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente con service_role: se salta RLS por completo.
 * Uso exclusivo en Route Handlers, Server Actions de confianza, Cron Jobs
 * y el pipeline de Python (variable equivalente ahi). JAMAS importar este
 * archivo desde un componente que pueda ejecutarse en el browser: Next.js
 * fallaria el build si SUPABASE_SERVICE_ROLE_KEY llegara a un bundle de
 * cliente porque la variable no tiene el prefijo NEXT_PUBLIC_.
 */
export function createAdminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    },
  );
}
