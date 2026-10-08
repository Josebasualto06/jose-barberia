import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { addDaysToDate, utcToZonedParts, zonedToUtc } from "../../src/lib/time";

import { asRole, createTestDb, pgErrorCode, SQLSTATE } from "./harness";

const TZ = "America/Santiago";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SERVICE = "a0000000-0000-4000-8000-0000000000a1";
const client = (n: number) => `c0000000-0000-4000-8000-00000000000${n}`;
const today = utcToZonedParts(new Date(), TZ).date;
const daysAgo = (n: number) => addDaysToDate(today, -n);

let db: PGlite;

async function visit(clientN: number, date: string, status: string, price: number, time = "10:00") {
  const startsAt = zonedToUtc(date, time, TZ).toISOString();
  await db.query(
    `insert into public.appointments (barber_id, client_id, service_id, starts_at, ends_at, status, price_charged)
     values ($1, $2, $3, $4, $4, $5, $6)`,
    [A, client(clientN), SERVICE, startsAt, status, price],
  );
}

beforeAll(async () => {
  db = await createTestDb();
  await db.query("insert into auth.users (id, email) values ($1, 'a@test.cl'), ($2, 'b@test.cl')", [A, B]);
  await db.query("insert into public.services (id, barber_id, name, price, duration_minutes) values ($1, $2, 'Corte', 10000, 30)", [
    SERVICE,
    A,
  ]);
  for (let n = 1; n <= 6; n++) {
    await db.query("insert into public.clients (id, barber_id, full_name, phone_e164) values ($1, $2, $3, $4)", [
      client(n),
      A,
      `Cliente ${n}`,
      `+5691111111${n}`,
    ]);
  }
  for (const ago of [60, 40, 20]) await visit(1, daysAgo(ago), "completada", 10000);
  await visit(2, daysAgo(30), "completada", 15000);
  for (const ago of [100, 70]) await visit(3, daysAgo(ago), "completada", 10000);
  await visit(4, daysAgo(5), "completada", 5000);
  await visit(4, daysAgo(3), "no_show", 10000);
  // Mes fijo para nuevos vs recurrentes.
  await visit(5, "2025-03-10", "completada", 10000);
  await visit(5, "2025-04-05", "completada", 10000);
  await visit(6, "2025-04-20", "completada", 10000);
}, 60_000);

describe("stats_daily: pérdida por inasistencias", () => {
  it("suma el precio de las citas marcadas como no asistió", async () => {
    const result = await asRole(db, "authenticated", A, (tx) =>
      tx.query<{ no_show_revenue: number; revenue: number }>("select no_show_revenue, revenue from public.stats_daily($1, $1)", [daysAgo(3)]),
    );
    expect(result.rows[0]).toEqual({ no_show_revenue: 10000, revenue: 0 });
  });
});

describe("stats_client_value", () => {
  it("ordena por lo gastado en todo el historial, con visitas e intervalo propio", async () => {
    const result = await asRole(db, "authenticated", A, (tx) =>
      tx.query<{ full_name: string; revenue: number; visits: number; median_interval_days: string | null }>(
        "select full_name, revenue, visits, median_interval_days::text from public.stats_client_value() where full_name in ('Cliente 1','Cliente 2','Cliente 3','Cliente 4')",
      ),
    );
    expect(result.rows).toEqual([
      { full_name: "Cliente 1", revenue: 30000, visits: 3, median_interval_days: "20.0" },
      { full_name: "Cliente 3", revenue: 20000, visits: 2, median_interval_days: "30.0" },
      { full_name: "Cliente 2", revenue: 15000, visits: 1, median_interval_days: null },
      { full_name: "Cliente 4", revenue: 5000, visits: 1, median_interval_days: null },
    ]);
  });

  it("no cuenta las inasistencias como visitas ni como ingreso", async () => {
    const result = await asRole(db, "authenticated", A, (tx) =>
      tx.query<{ visits: number; revenue: number }>("select visits, revenue from public.stats_client_value() where full_name = 'Cliente 4'"),
    );
    expect(result.rows[0]).toEqual({ visits: 1, revenue: 5000 });
  });
});

describe("stats_visit_rhythm", () => {
  it("mediana y rango de los ritmos por cliente (2+ visitas)", async () => {
    const result = await asRole(db, "authenticated", A, (tx) =>
      tx.query<{ clients: number; median_days: string; p25_days: string; p75_days: string }>(
        "select clients, median_days::text, p25_days::text, p75_days::text from public.stats_visit_rhythm()",
      ),
    );
    // Clientes 1 (20 días), 3 (30) y 5 (26: 10-mar -> 5-abr).
    expect(result.rows[0]).toEqual({ clients: 3, median_days: "26.0", p25_days: "23.0", p75_days: "28.0" });
  });
});

describe("stats_clients_monthly", () => {
  it("nuevo = mes de la primera visita completada; recurrente = ya había venido antes", async () => {
    const result = await asRole(db, "authenticated", A, (tx) =>
      tx.query<{ month: string; new_clients: number; returning_clients: number }>(
        "select month::text, new_clients, returning_clients from public.stats_clients_monthly('2025-03-01', '2025-04-30')",
      ),
    );
    expect(result.rows).toEqual([
      { month: "2025-03-01", new_clients: 1, returning_clients: 0 },
      { month: "2025-04-01", new_clients: 1, returning_clients: 1 },
    ]);
  });
});

describe("meta mensual", () => {
  it("el barbero puede fijar su meta, no una negativa, y no la de otro", async () => {
    const own = await asRole(db, "authenticated", A, (tx) =>
      tx.query("update public.barbers set monthly_revenue_goal = 2000000 where id = $1", [A]),
    );
    expect(own.affectedRows).toBe(1);

    expect(
      await pgErrorCode(asRole(db, "authenticated", A, (tx) => tx.query("update public.barbers set monthly_revenue_goal = -1 where id = $1", [A]))),
    ).toBe(SQLSTATE.checkViolation);

    const foreign = await asRole(db, "authenticated", A, (tx) =>
      tx.query("update public.barbers set monthly_revenue_goal = 1 where id = $1", [B]),
    );
    expect(foreign.affectedRows).toBe(0);
  });

  it("anon no puede ejecutar las funciones nuevas", async () => {
    for (const sql of ["select * from public.stats_client_value()", "select * from public.stats_visit_rhythm()"]) {
      expect(await pgErrorCode(asRole(db, "anon", null, (tx) => tx.query(sql)))).toBe(SQLSTATE.insufficientPrivilege);
    }
  });
});
