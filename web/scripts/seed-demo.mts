/**
 * Crea (o recrea) la cuenta DEMO con datos ficticios realistas, separada de la
 * cuenta real del barbero. Solo toca el usuario demo@jb-barberia.example.
 *
 *   npm run seed-demo -- --yes             recrea el usuario (contraseña nueva)
 *   npm run seed-demo -- --yes --refresh   datos al día de hoy, misma contraseña
 */
import { createClient } from "@supabase/supabase-js";

import type { Database } from "../src/lib/supabase/database.types.ts";
import { utcToZonedParts, zonedToUtc } from "../src/lib/time.ts";
import { generateDemoData } from "./demo-data.ts";

const DEMO_EMAIL = "demo@jb-barberia.example";
const TZ = "America/Santiago";
const DAY = 86_400_000;

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name} en .env.local`);
  return value;
}

const url = requiredEnv("NEXT_PUBLIC_SUPABASE_URL");
if (!/^https?:\/\/(127\.0\.0\.1|localhost)/.test(url) && !process.argv.includes("--yes")) {
  console.error(`${url} no es local. Este script borra y recrea la cuenta demo; confirma con --yes.`);
  process.exit(2);
}
const admin = createClient<Database>(url, requiredEnv("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

function check<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  if (result.error || result.data === null) throw new Error(`${what}: ${result.error?.message ?? "sin datos"}`);
  return result.data;
}

/** Borra los datos del barbero demo (nunca de otro: todo filtra su barber_id), en orden de FKs. */
async function wipeDemoData(barberId: string) {
  // Fotos: Storage no tiene FK, se borran por carpeta (barbero/cliente/archivo).
  const photos = admin.storage.from("client-photos");
  const folders = await photos.list(barberId, { limit: 1000 });
  for (const folder of folders.data ?? []) {
    const files = await photos.list(`${barberId}/${folder.name}`, { limit: 1000 });
    const paths = (files.data ?? []).map((file) => `${barberId}/${folder.name}/${file.name}`);
    if (paths.length > 0) await photos.remove(paths);
  }
  // ml_runs y appointments arrastran en cascada predicciones y reminder_log.
  const tables = [
    "ml_insights",
    "ml_runs",
    "appointments",
    "waitlist_entries",
    "privacy_requests",
    "booking_attempts",
    "clients",
    "services",
    "business_hours",
    "time_blocks",
  ] as const;
  for (const table of tables) {
    const { error } = await admin.from(table).delete().eq("barber_id", barberId);
    if (error) throw new Error(`borrar ${table}: ${error.message}`);
  }
}

async function main() {
  const users = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (users.error) throw new Error(`listar usuarios: ${users.error.message}`);
  const previous = users.data.users.find((user) => user.email === DEMO_EMAIL);

  let barberId: string;
  let password: string | null = null;
  if (previous && process.argv.includes("--refresh")) {
    // 1-2. Misma cuenta y contraseña: solo se reemplazan los datos.
    barberId = previous.id;
    await wipeDemoData(barberId);
    console.log("Datos anteriores de la demo eliminados (se mantiene la cuenta).");
  } else {
    // 1. Borrar la demo anterior (cascada a todos sus datos). Nunca otro usuario.
    if (previous) {
      const removed = await admin.auth.admin.deleteUser(previous.id);
      if (removed.error) throw new Error(`borrar demo anterior: ${removed.error.message}`);
      console.log("Demo anterior eliminada.");
    }

    // 2. Crear el usuario demo (el trigger crea su fila de barbero).
    password = `Demo-${crypto.randomUUID().slice(0, 8)}-1`;
    const created = await admin.auth.admin.createUser({
      email: DEMO_EMAIL,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Barbero Demo", business_name: "Barbería Demo" },
    });
    if (created.error || !created.data.user) throw new Error(`crear usuario demo: ${created.error?.message}`);
    barberId = created.data.user.id;
  }

  check(
    await admin
      .from("barbers")
      // ml_enabled: la demo sirve para probar el pipeline de data-science/ (datos ficticios).
      .update({ slug: "demo-barberia", city: "Santiago", whatsapp_phone: "+56900000000", buffer_minutes: 0, slot_step_minutes: 15, ml_enabled: true })
      .eq("id", barberId)
      .select("id"),
    "configurar negocio demo",
  );

  // 3. Datos ficticios.
  const today = utcToZonedParts(new Date(), TZ).date;
  const data = generateDemoData({ seed: 2026, today });

  const services = check(
    await admin
      .from("services")
      .insert(data.services.map((s) => ({ barber_id: barberId, name: s.name, price: s.price, duration_minutes: s.durationMinutes })))
      .select("id, name"),
    "servicios",
  );
  const serviceId = new Map(data.services.map((s) => [s.key, services.find((row) => row.name === s.name)!.id]));

  check(
    await admin.from("business_hours").insert(data.hours.map((h) => ({ barber_id: barberId, ...h }))).select("id"),
    "horarios",
  );
  check(
    await admin
      .from("time_blocks")
      .insert(
        data.blocks.map((b) => ({
          barber_id: barberId,
          starts_at: zonedToUtc(b.startDate, b.startTime, TZ).toISOString(),
          ends_at: zonedToUtc(b.endDate, b.endTime, TZ).toISOString(),
          reason: b.reason,
        })),
      )
      .select("id"),
    "bloqueos",
  );

  const nowIso = new Date().toISOString();
  const clients = check(
    await admin
      .from("clients")
      .insert(
        data.clients.map((c) => ({
          barber_id: barberId,
          full_name: c.fullName,
          phone_e164: c.phone,
          marketing_consent: c.marketingConsent,
          marketing_consent_at: c.marketingConsent ? zonedToUtc(c.firstDay, "12:00", TZ).toISOString() : null,
        })),
      )
      .select("id, phone_e164"),
    "clientes",
  );
  const clientIdByPhone = new Map(clients.map((row) => [row.phone_e164, row.id]));
  const clientId = new Map(data.clients.map((c) => [c.key, clientIdByPhone.get(c.phone)!]));

  const rows = data.appointments.map((a) => {
    const startsAt = zonedToUtc(a.date, a.time, TZ);
    const createdAt = new Date(Math.min(startsAt.getTime() - a.leadDays * DAY - 3_600_000, Date.now()));
    return {
      barber_id: barberId,
      client_id: clientId.get(a.clientKey)!,
      service_id: serviceId.get(a.serviceKey)!,
      starts_at: startsAt.toISOString(),
      ends_at: startsAt.toISOString(), // lo recalcula el trigger
      status: a.status,
      price_charged: a.price,
      source: "manual" as const,
      created_at: createdAt.toISOString() > nowIso ? nowIso : createdAt.toISOString(),
    };
  });
  for (let index = 0; index < rows.length; index += 250) {
    check(await admin.from("appointments").insert(rows.slice(index, index + 250)).select("id"), `citas ${index}`);
  }

  console.log(`Demo lista: ${data.clients.length} clientes, ${rows.length} citas, ${data.services.length} servicios.`);
  console.log(`\n  Correo:     ${DEMO_EMAIL}\n  Contraseña: ${password ?? "la misma de antes"}\n`);
  console.log("Es una cuenta de demostración con datos ficticios, separada de tu cuenta real.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
