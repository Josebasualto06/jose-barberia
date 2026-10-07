import { existsSync, readFileSync, rmSync } from "node:fs";

import { deleteE2EUser, E2E_STATE_FILE, type E2EUser } from "./supabase-admin";

export default async function globalTeardown() {
  if (!existsSync(E2E_STATE_FILE)) return;
  const user = JSON.parse(readFileSync(E2E_STATE_FILE, "utf8")) as E2EUser;
  await deleteE2EUser(user.id);
  rmSync(E2E_STATE_FILE);
}
