import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { asRole, createTestDb } from "./harness";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SERVICE = "a0000000-0000-4000-8000-000000000001";
const CLIENT = "a0000000-0000-4000-8000-000000000002";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await db.query("insert into auth.users (id, email) values ($1, 'a@test.cl')", [A]);
  await db.query(
    "insert into public.services (id, barber_id, name, price, duration_minutes) values ($1, $2, 'Corte', 10000, 30)",
    [SERVICE, A],
  );
  await db.query("insert into public.clients (id, barber_id, full_name, phone_e164) values ($1, $2, 'C', '+56911111111')", [
    CLIENT,
    A,
  ]);
}, 60_000);

const insert = (startsAt: string, price: number | null = null) => (tx: Transaction) =>
  tx.query<{ id: string; price_charged: number }>(
    `insert into public.appointments (barber_id, client_id, service_id, starts_at, ends_at, price_charged)
     values ($1, $2, $3, $4, $4, $5) returning id, price_charged`,
    [A, CLIENT, SERVICE, startsAt, price],
  );

describe("precio congelado en la cita", () => {
  it("sin precio explícito, la cita toma el precio actual del servicio", async () => {
    const result = await asRole(db, "authenticated", A, insert("2026-11-02T13:00:00Z"));
    expect(result.rows[0]?.price_charged).toBe(10000);
  });

  it("respeta un precio explícito (descuento)", async () => {
    const result = await asRole(db, "authenticated", A, insert("2026-11-02T14:00:00Z", 8000));
    expect(result.rows[0]?.price_charged).toBe(8000);
  });

  it("subir el precio del servicio NO cambia las citas ya creadas", async () => {
    const prices = await asRole(db, "authenticated", A, async (tx) => {
      const created = await insert("2026-11-02T15:00:00Z")(tx);
      await tx.query("update public.services set price = 13000 where id = $1", [SERVICE]);
      const later = await insert("2026-11-02T16:00:00Z")(tx);
      const first = await tx.query<{ price_charged: number }>("select price_charged from public.appointments where id = $1", [
        created.rows[0]?.id,
      ]);
      return { before: first.rows[0]?.price_charged, after: later.rows[0]?.price_charged };
    });
    expect(prices).toEqual({ before: 10000, after: 13000 });
  });

  it("reagendar no recalcula el precio", async () => {
    const price = await asRole(db, "authenticated", A, async (tx) => {
      const created = await insert("2026-11-03T13:00:00Z", 9000)(tx);
      const moved = await tx.query<{ price_charged: number }>(
        "update public.appointments set starts_at = '2026-11-03T15:00:00Z' where id = $1 returning price_charged",
        [created.rows[0]?.id],
      );
      return moved.rows[0]?.price_charged;
    });
    expect(price).toBe(9000);
  });
});
