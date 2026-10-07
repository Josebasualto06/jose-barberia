import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { adminClient, E2E_STATE_FILE, type E2EUser } from "./supabase-admin";

export default async function globalSetup() {
  const email = `e2e-${Date.now()}@example.test`;
  const password = `E2e-${crypto.randomUUID()}-1`;
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Barbero E2E", business_name: "Barbería E2E" },
  });
  if (error || !data.user) throw new Error(`No se pudo crear el usuario e2e: ${error?.message}`);

  const user: E2EUser = { id: data.user.id, email, password };
  mkdirSync(path.dirname(E2E_STATE_FILE), { recursive: true });
  writeFileSync(E2E_STATE_FILE, JSON.stringify(user));
}
