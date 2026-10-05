/**
 * Base de datos en Supabase Cloud usando SUPABASE_DB_URL de .env.local.
 * La contraseña nunca se imprime: toda la salida de la CLI pasa por redact().
 *
 *   npm run db:push -- --dry-run   muestra qué migraciones se aplicarían
 *   npm run db:push                aplica las migraciones pendientes
 *   npm run db:types               regenera src/lib/supabase/database.types.ts
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO_DIR = path.resolve(WEB_DIR, "..");
const CLI = path.join(WEB_DIR, "node_modules", "supabase", "dist", "supabase.js");
const TYPES_FILE = path.join(WEB_DIR, "src", "lib", "supabase", "database.types.ts");

process.loadEnvFile(path.join(WEB_DIR, ".env.local"));

const dbUrl = process.env.SUPABASE_DB_URL;
if (!dbUrl || dbUrl.includes("[YOUR-PASSWORD]")) {
  console.error("Falta SUPABASE_DB_URL en web/.env.local (Connect -> Session pooler, con tu contraseña).");
  process.exit(2);
}
const password = decodeURIComponent(new URL(dbUrl).password);

function redact(text: string): string {
  let result = text.split(dbUrl!).join("postgresql://***");
  if (password) {
    result = result.split(password).join("***").split(encodeURIComponent(password)).join("***");
  }
  return result;
}

function supabase(args: string[]): string {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd: REPO_DIR,
    env: process.env,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
  if (result.stderr) process.stderr.write(redact(result.stderr));
  if (result.status !== 0) {
    if (result.stdout) process.stdout.write(redact(result.stdout));
    process.exit(result.status ?? 1);
  }
  return result.stdout;
}

const [command, ...rest] = process.argv.slice(2);

switch (command) {
  case "push": {
    process.stdout.write(redact(supabase(["db", "push", "--db-url", dbUrl, "--yes", ...rest])));
    break;
  }
  case "types": {
    const types = supabase(["gen", "types", "typescript", "--db-url", dbUrl, "--schema", "public"]);
    writeFileSync(TYPES_FILE, types);
    const prettier = path.join(WEB_DIR, "node_modules", "prettier", "bin", "prettier.cjs");
    const formatted = spawnSync(process.execPath, [prettier, "--write", "--print-width", "100", TYPES_FILE], {
      cwd: WEB_DIR,
      stdio: "inherit",
    });
    if (formatted.status !== 0) process.exit(formatted.status ?? 1);
    console.log(`Tipos regenerados en ${path.relative(WEB_DIR, TYPES_FILE)}`);
    break;
  }
  default:
    console.error("Uso: node scripts/db.mts <push|types> [--dry-run]");
    process.exit(2);
}
