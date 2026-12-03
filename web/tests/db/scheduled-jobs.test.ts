import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { asRole, createTestDb, pgErrorCode, SQLSTATE } from "./harness";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SERVICE_A = "a0000000-0000-4000-8000-000000000001";
const SERVICE_B = "b0000000-0000-4000-8000-000000000001";
// A guarda 3 años (por defecto); B, 1 año.
const OLD_A = "a0000000-0000-4000-8000-0000000000c1"; // última cita hace 4 años -> vence
const RECENT_A = "a0000000-0000-4000-8000-0000000000c2"; // cita vieja + una de hace 1 mes -> no vence
const NEW_A = "a0000000-0000-4000-8000-0000000000c3"; // nunca vino, alta reciente -> no vence
const OLD_B = "b0000000-0000-4000-8000-0000000000c1"; // última cita hace 2 años, plazo 1 -> vence
const GONE_B = "b0000000-0000-4000-8000-0000000000c2"; // ya anonimizado -> no aparece

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await db.query("insert into auth.users (id, email) values ($1, 'a@test.cl'), ($2, 'b@test.cl')", [A, B]);
  await db.query("update public.barbers set retention_years = 1 where id = $1", [B]);
  await db.query(
    "insert into public.services (id, barber_id, name, price, duration_minutes) values ($1, $2, 'Corte', 10000, 30), ($3, $4, 'Corte', 9000, 30)",
    [SERVICE_A, A, SERVICE_B, B],
  );
  await db.query(
    `insert into public.clients (id, barber_id, full_name, phone_e164, created_at) values
       ($1, $5, 'Viejo A', '+56911111111', now() - interval '5 years'),
       ($2, $5, 'Reciente A', '+56911111112', now() - interval '5 years'),
       ($3, $5, 'Nuevo A', '+56911111113', now() - interval '2 days'),
       ($4, $6, 'Viejo B', '+56922222221', now() - interval '3 years')`,
    [OLD_A, RECENT_A, NEW_A, OLD_B, A, B],
  );
  await db.query(
    `insert into public.clients (id, barber_id, full_name, phone_e164, anonymized_at, created_at)
     values ($1, $2, 'Cliente anonimizado', null, now(), now() - interval '5 years')`,
    [GONE_B, B],
  );
  await db.query(
    `insert into public.appointments (barber_id, client_id, service_id, starts_at, ends_at, status) values
       ($1, $2, $5, now() - interval '4 years', now(), 'completada'),
       ($1, $3, $5, now() - interval '4 years 1 day', now(), 'completada'),
       ($1, $3, $5, now() - interval '1 month', now(), 'completada'),
       ($4, $6, $7, now() - interval '2 years', now(), 'completada')`,
    [A, OLD_A, RECENT_A, B, SERVICE_A, OLD_B, SERVICE_B],
  );
}, 60_000);

describe("clients_past_retention_all", () => {
  it("lista, de todos los barberos, a quienes superan el plazo de su barbero", async () => {
    const rows = await asRole(db, "service_role", null, (tx) =>
      tx.query<{ barber_id: string; client_id: string }>("select * from public.clients_past_retention_all() order by client_id"),
    );
    expect(rows.rows).toEqual([
      { barber_id: A, client_id: OLD_A },
      { barber_id: B, client_id: OLD_B },
    ]);
  });

  it("service_role puede anonimizarlos con la misma función del barbero", async () => {
    const row = await asRole(db, "service_role", null, async (tx) => {
      await tx.query("select public.anonymize_client($1)", [OLD_B]);
      return (await tx.query("select full_name, phone_e164 from public.clients where id = $1", [OLD_B])).rows[0];
    });
    expect(row).toEqual({ full_name: "Cliente anonimizado", phone_e164: null });
  });
});

describe("purge_expired_data", () => {
  it("borra los intentos de reserva de más de 24 h y deja los recientes", async () => {
    const result = await asRole(db, "service_role", null, async (tx) => {
      await tx.query(
        `insert into public.booking_attempts (barber_id, ip_hash, created_at) values
           ($1, $2, now() - interval '25 hours'), ($1, $2, now() - interval '2 hours')`,
        [A, "a".repeat(64)],
      );
      const deleted = await tx.query<{ result: { booking_attempts: number } }>("select public.purge_expired_data() as result");
      const left = await tx.query<{ n: number }>("select count(*)::int as n from public.booking_attempts");
      return { deleted: deleted.rows[0].result, left: left.rows[0].n };
    });
    expect(result).toEqual({ deleted: { booking_attempts: 1, waitlist_entries: 0 }, left: 1 });
  });
});

describe("permisos de las tareas programadas", () => {
  it.each(["anon", "authenticated"] as const)("%s no puede ejecutarlas", async (role) => {
    const userId = role === "authenticated" ? A : null;
    for (const sql of ["select public.purge_expired_data()", "select * from public.clients_past_retention_all()"]) {
      expect(await asRole(db, role, userId, (tx) => pgErrorCode(tx.query(sql)))).toBe(SQLSTATE.insufficientPrivilege);
    }
  });
});
