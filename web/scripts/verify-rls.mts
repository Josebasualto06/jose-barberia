/**
 * Verificación end-to-end de aislamiento contra un Supabase real.
 *
 *   node --env-file=.env.local scripts/verify-rls.mts          (Supabase local)
 *   node --env-file=.env.local scripts/verify-rls.mts --yes    (proyecto remoto)
 *
 * Crea dos barberos de prueba, verifica que ninguno ve ni modifica datos del
 * otro, que la anon key no lee nada y que 10 reservas simultáneas del mismo
 * horario dejan exactamente una cita. Al final borra ambas cuentas (cascada).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "../src/lib/supabase/database.types";

type Db = SupabaseClient<Database>;

const TABLES = [
  "barbers",
  "business_hours",
  "time_blocks",
  "services",
  "clients",
  "appointments",
  "reminder_log",
  "ml_runs",
  "ml_demand_forecast",
  "ml_client_segments",
  "ml_client_risk",
  "ml_noshow_scores",
  "ml_insights",
  "booking_attempts",
  "privacy_requests",
  "waitlist_entries",
] as const;

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable de entorno ${name} (revisa .env.local).`);
  return value;
}

const url = requiredEnv("NEXT_PUBLIC_SUPABASE_URL");
const anonKey = requiredEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const serviceKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");

const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url);
if (!isLocal && !process.argv.includes("--yes")) {
  console.error(`${url} no es local. Este script crea y borra usuarios de prueba; confirma con --yes.`);
  process.exit(2);
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin: Db = createClient<Database>(url, serviceKey, noSession);
const anon: Db = createClient<Database>(url, anonKey, noSession);

const results: { name: string; ok: boolean; detail?: string }[] = [];
function check(name: string, ok: boolean, detail?: string) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail && !ok ? ` -> ${detail}` : ""}`);
}

async function createBarber(tag: string): Promise<{ id: string; client: Db }> {
  const email = `rls-${tag}-${Date.now()}@example.test`;
  const password = `Prueba-${crypto.randomUUID()}-1`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Barbero ${tag}`, business_name: `Barbería ${tag}` },
  });
  if (error || !data.user) throw new Error(`No se pudo crear el usuario ${tag}: ${error?.message}`);

  const client = createClient<Database>(url, anonKey, noSession);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw new Error(`No se pudo iniciar sesión como ${tag}: ${signIn.error.message}`);
  return { id: data.user.id, client };
}

async function seed(barber: { id: string; client: Db }, phone: string) {
  const service = await barber.client
    .from("services")
    .insert({ barber_id: barber.id, name: "Corte", price: 10000, duration_minutes: 30 })
    .select("id")
    .single();
  const client = await barber.client
    .from("clients")
    .insert({ barber_id: barber.id, full_name: "Cliente prueba", phone_e164: phone })
    .select("id")
    .single();
  if (service.error || client.error) {
    throw new Error(`Seed falló: ${service.error?.message ?? client.error?.message}`);
  }
  return { serviceId: service.data.id, clientId: client.data.id };
}

async function main() {
  const a = await createBarber("a");
  const b = await createBarber("b");

  try {
    const barbers = await admin.from("barbers").select("id").in("id", [a.id, b.id]);
    check("el trigger crea la fila de barbero al registrarse", barbers.data?.length === 2);

    const seedA = await seed(a, "+56911111111");
    const seedB = await seed(b, "+56922222222");
    check("un barbero puede crear sus propios servicios y clientes", true);

    const ownClients = await a.client.from("clients").select("barber_id");
    check(
      "A solo ve sus clientes",
      ownClients.data?.length === 1 && ownClients.data.every((row) => row.barber_id === a.id),
      JSON.stringify(ownClients.data ?? ownClients.error),
    );

    const foreignRead = await a.client.from("clients").select("id").eq("id", seedB.clientId);
    check("A no puede leer un cliente de B aunque conozca su id", foreignRead.data?.length === 0);

    const foreignUpdate = await a.client
      .from("clients")
      .update({ full_name: "Hackeado" })
      .eq("id", seedB.clientId)
      .select("id");
    check("A no puede editar un cliente de B", foreignUpdate.data?.length === 0);

    const foreignInsert = await a.client
      .from("clients")
      .insert({ barber_id: b.id, full_name: "Intruso", phone_e164: "+56933333333" });
    check("A no puede crear clientes a nombre de B", foreignInsert.error?.code === "42501", foreignInsert.error?.code);

    const crossFk = await a.client.from("appointments").insert({
      barber_id: a.id,
      client_id: seedB.clientId,
      service_id: seedA.serviceId,
      starts_at: "2030-01-07T13:00:00Z",
      ends_at: "2030-01-07T13:30:00Z",
    });
    check("A no puede agendar con el cliente de B", crossFk.error?.code === "23503", crossFk.error?.code);

    const anonReadable: string[] = [];
    for (const table of TABLES) {
      const { error } = await anon.from(table).select("*").limit(1);
      if (!error) anonReadable.push(table);
    }
    check("la anon key no puede leer ninguna tabla", anonReadable.length === 0, anonReadable.join(", "));

    // La reserva pública solo la ejecuta el servidor (service_role) tras validar Turnstile y la hora.
    const directBooking = {
      p_barber_id: b.id,
      p_service_id: seedB.serviceId,
      p_starts_at: "2030-01-09T13:00:00Z",
      p_full_name: "Directo",
      p_phone_e164: "+56944444444",
      p_marketing_consent: false,
    };
    const [anonBook, barberBook] = await Promise.all([
      anon.rpc("book_public_appointment", directBooking),
      a.client.rpc("book_public_appointment", directBooking),
    ]);
    check(
      "ni la anon key ni un barbero pueden llamar directo a la reserva pública",
      anonBook.error?.code === "42501" && barberBook.error?.code === "42501",
      `anon=${anonBook.error?.code ?? "ok"}, barbero=${barberBook.error?.code ?? "ok"}`,
    );

    const attempts = await Promise.all(
      Array.from({ length: 10 }, () =>
        a.client.from("appointments").insert({
          barber_id: a.id,
          client_id: seedA.clientId,
          service_id: seedA.serviceId,
          starts_at: "2030-01-08T13:00:00Z",
          ends_at: "2030-01-08T13:30:00Z",
        }),
      ),
    );
    const succeeded = attempts.filter((attempt) => !attempt.error).length;
    const overlapErrors = attempts.filter((attempt) => attempt.error?.code === "23P01").length;
    check(
      "10 reservas simultáneas del mismo horario => exactamente 1 cita",
      succeeded === 1 && overlapErrors === 9,
      `exitosas=${succeeded}, rechazadas por traslape=${overlapErrors}`,
    );
  } finally {
    await admin.auth.admin.deleteUser(a.id);
    await admin.auth.admin.deleteUser(b.id);
    const leftovers = await admin.from("barbers").select("id").in("id", [a.id, b.id]);
    check("borrar las cuentas elimina sus datos en cascada", leftovers.data?.length === 0);
  }

  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} verificaciones OK`);
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
