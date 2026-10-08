import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { addDaysToDate, utcToZonedParts, zonedToUtc } from "../../src/lib/time";

import { asRole, createTestDb, pgErrorCode, SQLSTATE } from "./harness";

const TZ = "America/Santiago";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SERVICE_A = "a0000000-0000-4000-8000-0000000000a1";
const SERVICE_B = "b0000000-0000-4000-8000-0000000000b1";
const client = (n: number) => `c0000000-0000-4000-8000-00000000000${n}`;
const CLIENT_B = "b0000000-0000-4000-8000-0000000000c1";

// Lunes 6-oct-2025 (horario de verano, UTC-3).
const MONDAY = "2025-10-06";
const today = utcToZonedParts(new Date(), TZ).date;
const daysAgo = (n: number) => addDaysToDate(today, -n);

let db: PGlite;

async function appointment(barber: string, service: string, clientId: string, date: string, time: string, status: string, price: number) {
  const startsAt = zonedToUtc(date, time, TZ).toISOString();
  await db.query(
    `insert into public.appointments (barber_id, client_id, service_id, starts_at, ends_at, status, price_charged)
     values ($1, $2, $3, $4, $4, $5, $6)`,
    [barber, clientId, service, startsAt, status, price],
  );
}

beforeAll(async () => {
  db = await createTestDb();
  await db.query("insert into auth.users (id, email) values ($1, 'a@test.cl'), ($2, 'b@test.cl')", [A, B]);
  await db.query(
    `insert into public.services (id, barber_id, name, price, duration_minutes) values
       ($1, $2, 'Corte', 10000, 30), ($3, $4, 'Corte B', 10000, 30)`,
    [SERVICE_A, A, SERVICE_B, B],
  );
  for (let n = 1; n <= 7; n++) {
    await db.query("insert into public.clients (id, barber_id, full_name, phone_e164) values ($1, $2, $3, $4)", [
      client(n),
      A,
      `Cliente ${n}`,
      `+5691111111${n}`,
    ]);
  }
  await db.query("insert into public.clients (id, barber_id, full_name, phone_e164) values ($1, $2, 'B', '+56922222222')", [
    CLIENT_B,
    B,
  ]);
  await db.query("insert into public.business_hours (barber_id, weekday, opens, closes) values ($1, 1, '10:00', '12:00')", [A]);
  await db.query("insert into public.time_blocks (barber_id, starts_at, ends_at, reason) values ($1, $2, $3, 'trámite')", [
    A,
    zonedToUtc(MONDAY, "11:30", TZ).toISOString(),
    zonedToUtc(MONDAY, "12:00", TZ).toISOString(),
  ]);

  // Día fijo para métricas diarias y ocupación.
  await appointment(A, SERVICE_A, client(1), MONDAY, "10:00", "completada", 10000);
  await appointment(A, SERVICE_A, client(2), MONDAY, "23:30", "completada", 12000); // 02:30 UTC del martes
  await appointment(A, SERVICE_A, client(3), MONDAY, "11:00", "cancelada", 10000);
  await appointment(A, SERVICE_A, client(3), "2025-10-07", "10:00", "no_show", 10000);
  await appointment(B, SERVICE_B, CLIENT_B, MONDAY, "10:00", "completada", 99000);

  // Fechas relativas a hoy para "por volver" y retención.
  for (const ago of [100, 80, 60]) await appointment(A, SERVICE_A, client(4), daysAgo(ago), "10:00", "completada", 10000);
  for (const ago of [100, 80]) await appointment(A, SERVICE_A, client(5), daysAgo(ago), "11:00", "completada", 10000);
  await appointment(A, SERVICE_A, client(5), addDaysToDate(today, 3), "10:00", "pendiente", 10000);
  for (const ago of [30, 10]) await appointment(A, SERVICE_A, client(6), daysAgo(ago), "10:00", "completada", 10000);
  await appointment(A, SERVICE_A, client(7), daysAgo(100), "12:00", "completada", 10000);
}, 60_000);

describe("stats_daily", () => {
  it("agrupa por día LOCAL: la cita del lunes 23:30 cuenta el lunes, no el martes (UTC)", async () => {
    const result = await asRole(db, "authenticated", A, (tx) =>
      tx.query<Record<string, unknown>>("select * from public.stats_daily($1, $2)", [MONDAY, "2025-10-08"]),
    );
    expect(result.rows.map((row) => ({ ...row, day: String(row.day instanceof Date ? row.day.toISOString().slice(0, 10) : row.day) }))).toEqual([
      { day: MONDAY, appointments: 2, completed: 2, no_shows: 0, cancelled: 1, revenue: 22000, expected_revenue: 0, no_show_revenue: 0 },
      { day: "2025-10-07", appointments: 0, completed: 0, no_shows: 1, cancelled: 0, revenue: 0, expected_revenue: 0, no_show_revenue: 10000 },
      { day: "2025-10-08", appointments: 0, completed: 0, no_shows: 0, cancelled: 0, revenue: 0, expected_revenue: 0, no_show_revenue: 0 },
    ]);
  });

  it("no mezcla datos de otro barbero", async () => {
    const result = await asRole(db, "authenticated", B, (tx) =>
      tx.query<{ revenue: number }>("select revenue from public.stats_daily($1, $1)", [MONDAY]),
    );
    expect(result.rows[0]?.revenue).toBe(99000);
  });
});

describe("stats_weekday_hour (ocupación)", () => {
  it("disponible = horario − bloqueos; ocupado = citas activas dentro de lo disponible", async () => {
    const result = await asRole(db, "authenticated", A, (tx) =>
      tx.query<{ hour: number; available_minutes: number; booked_minutes: number; appointments: number }>(
        "select hour, available_minutes, booked_minutes, appointments from public.stats_weekday_hour($1, $1) where weekday = 1 and hour in (10, 11, 23) order by hour",
        [MONDAY],
      ),
    );
    expect(result.rows).toEqual([
      { hour: 10, available_minutes: 60, booked_minutes: 30, appointments: 1 },
      { hour: 11, available_minutes: 30, booked_minutes: 0, appointments: 0 }, // bloqueo 11:30-12:00; la cancelada no ocupa
      { hour: 23, available_minutes: 0, booked_minutes: 0, appointments: 1 }, // fuera de horario: no infla la ocupación
    ]);
  });

  it("devuelve las 168 combinaciones día × hora", async () => {
    const result = await asRole(db, "authenticated", A, (tx) =>
      tx.query<{ n: number }>("select count(*)::int as n from public.stats_weekday_hour($1, $2)", [MONDAY, "2025-10-12"]),
    );
    expect(result.rows[0]?.n).toBe(168);
  });
});

describe("stats_services", () => {
  it("cuenta solo completadas y suma lo cobrado", async () => {
    const result = await asRole(db, "authenticated", A, (tx) =>
      tx.query<{ name: string; completed: number; revenue: number }>(
        "select name, completed, revenue from public.stats_services($1, $1)",
        [MONDAY],
      ),
    );
    expect(result.rows).toEqual([{ name: "Corte", completed: 2, revenue: 22000 }]);
  });
});

describe("stats_overdue_clients (por volver)", () => {
  type Row = { client_id: string; basis: string; expected_interval_days: number; days_since: number; ratio: number };
  const overdue = () =>
    asRole(db, "authenticated", A, (tx) => tx.query<Row>("select client_id, basis, expected_interval_days::float8, days_since, ratio::float8 from public.stats_overdue_clients()"));

  it("compara con el intervalo propio: cada 20 días y lleva 60 -> ratio 3", async () => {
    const row = (await overdue()).rows.find((r) => r.client_id === client(4));
    expect(row).toMatchObject({ basis: "personal", expected_interval_days: 20, days_since: 60, ratio: 3 });
  });

  it("excluye a quien ya tiene una cita futura agendada", async () => {
    expect((await overdue()).rows.some((r) => r.client_id === client(5))).toBe(false);
  });

  it("con una sola visita usa el intervalo general", async () => {
    const row = (await overdue()).rows.find((r) => r.client_id === client(7));
    expect(row?.basis).toBe("general");
  });

  it("ordena del más atrasado al menos atrasado", async () => {
    const ratios = (await overdue()).rows.map((r) => r.ratio);
    expect(ratios).toEqual([...ratios].sort((a, b) => b - a));
  });
});

describe("stats_retention", () => {
  it("cohorte por mes de primera visita y retorno dentro de 30/90 días", async () => {
    const cohort = `${daysAgo(100).slice(0, 7)}-01`;
    const result = await asRole(db, "authenticated", A, (tx) =>
      tx.query<Record<string, unknown>>("select * from public.stats_retention()"),
    );
    const row = result.rows.find((r) => String(r.cohort instanceof Date ? r.cohort.toISOString().slice(0, 10) : r.cohort) === cohort);
    // Clientes 4, 5 y 7 parten hace 100 días; 4 y 5 volvieron a los 20.
    expect(row).toMatchObject({ clients: 3, eligible_30: 3, returned_30: 2, eligible_90: 3, returned_90: 2 });
  });
});

describe("seguridad", () => {
  it("anon no puede ejecutar las funciones de estadísticas", async () => {
    for (const sql of ["select * from public.stats_daily('2025-10-06', '2025-10-06')", "select * from public.stats_overdue_clients()"]) {
      expect(await pgErrorCode(asRole(db, "anon", null, (tx) => tx.query(sql)))).toBe(SQLSTATE.insufficientPrivilege);
    }
  });
});
