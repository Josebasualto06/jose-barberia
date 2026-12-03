import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { asRole, createTestDb, pgErrorCode, SQLSTATE } from "./harness";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SERVICE_A = "a0000000-0000-4000-8000-000000000001";
const CLIENT_A = "a0000000-0000-4000-8000-000000000002";
const APPT_A = "a0000000-0000-4000-8000-000000000003";
const SERVICE_B = "b0000000-0000-4000-8000-000000000001";
const CLIENT_B = "b0000000-0000-4000-8000-000000000002";
const APPT_B = "b0000000-0000-4000-8000-000000000003";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await db.query("insert into auth.users (id, email) values ($1, 'a@test.cl'), ($2, 'b@test.cl')", [A, B]);
  await db.query(
    `insert into public.services (id, barber_id, name, price, duration_minutes) values ($1, $2, 'Corte', 10000, 30), ($3, $4, 'Corte B', 9000, 30)`,
    [SERVICE_A, A, SERVICE_B, B],
  );
  await db.query(
    `insert into public.clients (id, barber_id, full_name, phone_e164) values ($1, $2, 'Cliente A', '+56911111111'), ($3, $4, 'Cliente B', '+56922222222')`,
    [CLIENT_A, A, CLIENT_B, B],
  );
  await db.query(
    `insert into public.appointments (id, barber_id, client_id, service_id, starts_at, ends_at) values
       ($1, $2, $3, $4, now() + interval '1 day', now()), ($5, $6, $7, $8, now() + interval '1 day', now())`,
    [APPT_A, A, CLIENT_A, SERVICE_A, APPT_B, B, CLIENT_B, SERVICE_B],
  );
}, 60_000);

type Log = { barber?: string; appointment?: string; kind?: string; status?: string; method?: string; sentAt?: string | null };

function logAs(tx: Transaction, log: Log = {}) {
  return tx.query(
    "insert into public.reminder_log (barber_id, appointment_id, kind, status, method, sent_at) values ($1, $2, $3, $4, $5, $6)",
    [
      log.barber ?? A,
      log.appointment ?? APPT_A,
      log.kind ?? "24h",
      log.status ?? "sent",
      log.method ?? "manual",
      log.sentAt === undefined ? new Date().toISOString() : log.sentAt,
    ],
  );
}

describe("reminder_log: envíos manuales del barbero", () => {
  it("registra un envío propio y no lo duplica", async () => {
    const code = await asRole(db, "authenticated", A, async (tx) => {
      await logAs(tx);
      return pgErrorCode(logAs(tx));
    });
    expect(code).toBe(SQLSTATE.uniqueViolation);
  });

  it("puede omitir (sin hora de envío) y registrar el pedido de reseña", async () => {
    const rows = await asRole(db, "authenticated", A, async (tx) => {
      await logAs(tx, { status: "skipped", sentAt: null });
      await logAs(tx, { kind: "review" });
      return (await tx.query("select kind, status from public.reminder_log order by kind")).rows;
    });
    expect(rows).toEqual([
      { kind: "24h", status: "skipped" },
      { kind: "review", status: "sent" },
    ]);
  });

  it("no puede registrar citas de otro barbero", async () => {
    expect(await asRole(db, "authenticated", A, (tx) => pgErrorCode(logAs(tx, { appointment: APPT_B })))).toBe(
      SQLSTATE.foreignKeyViolation,
    );
    expect(await asRole(db, "authenticated", A, (tx) => pgErrorCode(logAs(tx, { barber: B, appointment: APPT_B })))).toBe(
      SQLSTATE.insufficientPrivilege,
    );
  });

  it("no puede escribir estados ni datos del envío automático", async () => {
    for (const log of [{ status: "pending" }, { status: "failed" }, { method: "auto" }]) {
      expect(await asRole(db, "authenticated", A, (tx) => pgErrorCode(logAs(tx, log)))).toBe(SQLSTATE.insufficientPrivilege);
    }
    const code = await asRole(db, "authenticated", A, (tx) =>
      pgErrorCode(
        tx.query(
          "insert into public.reminder_log (barber_id, appointment_id, kind, status, method, sent_at, provider_message_id) values ($1, $2, '2h', 'sent', 'manual', now(), 'x')",
          [A, APPT_A],
        ),
      ),
    );
    expect(code).toBe(SQLSTATE.insufficientPrivilege);
  });

  it("'enviado' exige hora de envío y el tipo debe ser conocido", async () => {
    expect(await asRole(db, "authenticated", A, (tx) => pgErrorCode(logAs(tx, { sentAt: null })))).toBe(SQLSTATE.checkViolation);
    expect(await asRole(db, "authenticated", A, (tx) => pgErrorCode(logAs(tx, { kind: "promo" })))).toBe(SQLSTATE.checkViolation);
  });

  it("deshace solo sus envíos manuales, no los automáticos", async () => {
    const deleted = await asRole(db, "superuser", null, async (tx) => {
      await tx.query(
        "insert into public.reminder_log (barber_id, appointment_id, kind, status, method, sent_at) values ($1, $2, '2h', 'sent', 'auto', now())",
        [A, APPT_A],
      );
      await tx.query("select set_config('role', 'authenticated', true)");
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: A, role: "authenticated" })]);
      await logAs(tx);
      const result = await tx.query("delete from public.reminder_log where appointment_id = $1", [APPT_A]);
      await tx.query("reset role");
      const left = await tx.query<{ method: string }>("select method from public.reminder_log where appointment_id = $1", [APPT_A]);
      return { affected: result.affectedRows, left: left.rows };
    });
    expect(deleted).toEqual({ affected: 1, left: [{ method: "auto" }] });
  });

  it("no ve ni borra los registros de otro barbero", async () => {
    const result = await asRole(db, "superuser", null, async (tx) => {
      await tx.query(
        "insert into public.reminder_log (barber_id, appointment_id, kind, status, method, sent_at) values ($1, $2, '24h', 'sent', 'manual', now())",
        [B, APPT_B],
      );
      await tx.query("select set_config('role', 'authenticated', true)");
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: A, role: "authenticated" })]);
      const seen = await tx.query("select 1 from public.reminder_log");
      const removed = await tx.query("delete from public.reminder_log where appointment_id = $1", [APPT_B]);
      return { seen: seen.rows.length, removed: removed.affectedRows };
    });
    expect(result).toEqual({ seen: 0, removed: 0 });
  });
});

describe("barbers: ajustes de mensajes", () => {
  const update = (tx: Transaction, column: string, value: unknown) =>
    tx.query(`update public.barbers set ${column} = $1 where id = $2`, [value, A]);

  it("el barbero guarda su link de reseñas y qué recordatorios quiere", async () => {
    const row = await asRole(db, "authenticated", A, async (tx) => {
      await update(tx, "review_url", "https://g.page/r/abc123/review");
      await update(tx, "remind_same_day", false);
      return (await tx.query("select review_url, remind_day_before, remind_same_day from public.barbers where id = $1", [A])).rows[0];
    });
    expect(row).toEqual({ review_url: "https://g.page/r/abc123/review", remind_day_before: true, remind_same_day: false });
  });

  it.each(["http://g.page/r/abc", "javascript:alert(1)", "https://g.page/r/a b"])("rechaza el link %s", async (url) => {
    expect(await asRole(db, "authenticated", A, (tx) => pgErrorCode(update(tx, "review_url", url)))).toBe(SQLSTATE.checkViolation);
  });
});
