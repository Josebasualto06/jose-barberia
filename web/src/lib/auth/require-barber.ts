import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { createClient } from "@/lib/supabase/server";

/**
 * Punto único de verificación de sesión para páginas y Server Actions del panel.
 * Devuelve el cliente con RLS y el id del barbero (= auth.uid()).
 * `cache` evita repetir la verificación dentro de un mismo request.
 */
export const requireBarber = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const barberId = data?.claims.sub;
  if (!barberId) redirect("/login");
  return { supabase, barberId };
});

/** Perfil del barbero logueado (RLS garantiza que solo vuelve el propio). */
export const getBarber = cache(async () => {
  const { supabase } = await requireBarber();
  const { data, error } = await supabase.from("barbers").select("*").single();
  if (error || !data) throw new Error("No se encontró el perfil del barbero para esta cuenta.");
  return data;
});
