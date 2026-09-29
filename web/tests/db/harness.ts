import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite, type Transaction } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHIM_PATH = path.join(HERE, "supabase-shim.sql");
const MIGRATIONS_DIR = path.resolve(HERE, "../../../supabase/migrations");

export type Role = "anon" | "authenticated" | "service_role" | "superuser";

export async function createTestDb(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { btree_gist, pgcrypto } });
  await db.exec(readFileSync(SHIM_PATH, "utf8"));

  const migrations = readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of migrations) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  return db;
}

/**
 * Ejecuta `fn` como `role` (y como el usuario `userId` si se indica, igual que
 * PostgREST: rol + claims del JWT) dentro de una transacción que siempre se
 * revierte. Si `fn` lanza un error, se propaga tras el rollback.
 */
export async function asRole<T>(
  db: PGlite,
  role: Role,
  userId: string | null,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  let result: T | undefined;
  await db.transaction(async (tx) => {
    if (role !== "superuser") {
      await tx.query("select set_config('role', $1, true)", [role]);
    }
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      userId ? JSON.stringify({ sub: userId, role }) : "",
    ]);
    result = await fn(tx);
    await tx.rollback();
  });
  return result as T;
}

/** Código SQLSTATE del error, o `undefined` si la operación no falló. */
export async function pgErrorCode(operation: Promise<unknown>): Promise<string | undefined> {
  try {
    await operation;
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  }
}

export const SQLSTATE = {
  insufficientPrivilege: "42501",
  foreignKeyViolation: "23503",
  uniqueViolation: "23505",
  checkViolation: "23514",
  exclusionViolation: "23P01",
} as const;
