/**
 * Crea la cuenta del barbero (dueño) ya confirmada, sin enviar correos.
 * Ejecutar en una terminal propia: la contraseña se escribe oculta y nunca se imprime.
 *
 *   npm run create-owner
 *
 * Se niega a correr si ya existe una cuenta: la app es de un solo barbero.
 */
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";

import { createClient } from "@supabase/supabase-js";

import { signupSchema } from "../src/lib/validation/auth.ts";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name} en .env.local`);
  return value;
}

async function askAll(questions: string[]): Promise<string[]> {
  const rl = createInterface({ input: stdin, output: stdout });
  const answers: string[] = [];
  for (const question of questions) answers.push((await rl.question(question)).trim());
  rl.close();
  return answers;
}

function askHidden(question: string): Promise<string> {
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");

  return new Promise((resolve) => {
    let value = "";
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\u0003") {
          stdout.write("\n");
          process.exit(130);
        } else if (char === "\r" || char === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          stdout.write("\n");
          resolve(value);
          return;
        } else if (char === "\u0008" || char === "\u007f") {
          if (value.length > 0) {
            value = value.slice(0, -1);
            stdout.write("\b \b");
          }
        } else {
          value += char;
          stdout.write("*");
        }
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  if (!stdin.isTTY) {
    console.error("Ejecuta este script en una terminal interactiva (la contraseña se escribe oculta).");
    process.exit(2);
  }

  const admin = createClient(requiredEnv("NEXT_PUBLIC_SUPABASE_URL"), requiredEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const existing = await admin.auth.admin.listUsers({ perPage: 1 });
  if (existing.error) throw new Error(`No se pudo consultar Supabase: ${existing.error.message}`);
  if (existing.data.users.length > 0) {
    console.error("Ya existe una cuenta en este proyecto. Esta app es de un solo barbero; no se crea otra.");
    process.exit(1);
  }

  console.log("Crear la cuenta del barbero (se crea ya confirmada, sin correo).\n");
  const [rawName, rawBusiness, rawEmail] = await askAll(["Tu nombre: ", "Nombre de la barbería: ", "Correo: "]);
  const input = {
    fullName: rawName,
    businessName: rawBusiness,
    email: rawEmail,
    password: await askHidden("Contraseña (8+ con letras y números): "),
    confirmPassword: await askHidden("Repite la contraseña: "),
  };

  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) console.error(`- ${issue.path.join(".")}: ${issue.message}`);
    process.exit(1);
  }

  const { email, password, fullName, businessName } = parsed.data;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, business_name: businessName },
  });
  if (error || !data.user) {
    console.error(`No se pudo crear la cuenta: ${error?.message ?? "respuesta vacía"}`);
    process.exit(1);
  }

  const barber = await admin.from("barbers").select("slug").eq("id", data.user.id).single();
  console.log(`\nCuenta creada y confirmada. Perfil de barbero: ${barber.data ? "OK" : "NO ENCONTRADO"}.`);
  console.log("Ingresa en http://localhost:3000/login");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
