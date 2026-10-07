import { createClient } from "@supabase/supabase-js";

import type { Database } from "../src/lib/supabase/database.types";

export const E2E_STATE_FILE = "test-results/e2e-user.json";

export type E2EUser = { id: string; email: string; password: string };

export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan variables de Supabase en .env.local");
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Borra la cuenta temporal: sus datos caen en cascada; las fotos se borran a mano (Storage no tiene FK). */
export async function deleteE2EUser(userId: string) {
  const admin = adminClient();
  const bucket = admin.storage.from("client-photos");
  const folders = await bucket.list(userId, { limit: 1000 });
  for (const folder of folders.data ?? []) {
    const files = await bucket.list(`${userId}/${folder.name}`, { limit: 1000 });
    const paths = (files.data ?? []).map((file) => `${userId}/${folder.name}/${file.name}`);
    if (paths.length > 0) await bucket.remove(paths);
  }
  await admin.auth.admin.deleteUser(userId);
}
