import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { addDaysToDate, utcToZonedParts, zonedToUtc } from "../../src/lib/time";

import { asRole, createTestDb, pgErrorCode, SQLSTATE } from "./harness";

const TZ = "America/Santiago";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CORTE = "a0000000-0000-4000-8000-0000000000a1";
const INACTIVO = "a0000000-0000-4000-8000-0000000000a2";
const CORTE_B = "b0000000-0000-4000-8000-0000000000b1";
const MATIAS = "a0000000-0000-4000-8000-0000000000c1";
const CLIENTE_B = "b0000000-0000-4000-8000-0000000000c1";
const today = utcToZonedParts(new Date(), TZ).date;
const inDays = (days: number) => addDaysToDate(today, days);
const at = (days: number, time: string) => zonedToUtc(inDays(days), time, TZ).toISOString();

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await db.query("insert into auth.users (id, email) values ($1, 'a@test.cl'), ($2, 'b@test.cl')", [A, B]);
  // Plazo para cancelar/cambiar: 24 h.
  await db.query("update public.barbers set cancellation_notice_hours = 24, max_advance_days = 30 where id = $1", [A]);
  await db.query(
    `insert into public.services (id, barber_id, name, price, duration_minutes, active) values
       ($1, $4, 'Corte', 12000, 30, true), ($2, $4, 'Viejo', 9000, 30, false), ($3, $5, 'Corte B', 8000, 30, true)`,
    [CORTE, INACTIVO, CORTE_B, A, B],
  );
  await db.query(
    `insert into public.clients (id, barber_id, full_name, phone_e164) values ($1, $2, 'Matías Rojas', '+56911111111'), ($3, $4, 'Cliente B', '+56922222222')`,
    [MATIAS, A, CLIENTE_B, B],
  );
}, 60_000);

async function appointment(tx: Transaction, startsAt: string, status = "confirmada", notes: string | null = null) {
  const result = await tx.query<{ id: string; public_token: string }>(
    `insert into public.appointments (barber_id, client_id, service_id, starts_at, ends_at, status, notes)
     values ($1, $2, $3, $4, $4, $5, $6) returning id, public_token`,
    [A, MATIAS, CORTE, startsAt, status, notes],
  );
  return result.rows[0];
}

const reschedule = (tx: Transaction, token: string, startsAt: string) =>
  tx.query<{ result: string }>("select public.reschedule_public_appointment($1, $2) as result", [token, startsAt]).then((r) => r.rows[0].result);

describe("reschedule_public_appointment", () => {
  it("mueve la cita, la deja pendiente y anota la hora anterior", async () => {
    const row = await asRole(db, "service_role", null, async (tx) => {
      const appt = await appointment(tx, at(3, "10:00"), "confirmada", "Prefiere degradado");
      const result = await reschedule(tx, appt.public_token, at(4, "11:00"));
      const saved = await tx.query<{ status: string; notes: string; same: boolean }>(
        "select status, notes, starts_at = $2::timestamptz as same from public.appointments where id = $1",
        [appt.id, at(4, "11:00")],
      );
      return { result, ...saved.rows[0] };
    });
    expect(row.result).toBe("cambiada");
    expect(row.status).toBe("pendiente");
    expect(row.same).toBe(true);
    expect(row.notes).toMatch(/^Prefiere degradado\nHora cambiada por el cliente desde su link \(antes: \d{2}-\d{2}-\d{4} 10:00\)\.$/);
  });

  it("respeta el plazo para cancelar, el estado y la hora futura", async () => {
    const results = await asRole(db, "service_role", null, async (tx) => {
      // En 2 h, con 24 h de plazo: ya no se puede cambiar.
      const tooLate = await appointment(tx, new Date(Date.now() + 2 * 3_600_000).toISOString());
      const done = await appointment(tx, at(5, "10:00"), "completada");
      const cancelled = await appointment(tx, at(6, "10:00"), "cancelada");
      const same = await appointment(tx, at(7, "10:00"));
      return {
        tooLate: await reschedule(tx, tooLate.public_token, at(8, "10:00")),
        done: await reschedule(tx, done.public_token, at(8, "11:00")),
        cancelled: await reschedule(tx, cancelled.public_token, at(8, "12:00")),
        same: await reschedule(tx, same.public_token, at(7, "10:00")),
        unknown: await reschedule(tx, "00000000-0000-4000-8000-000000000000", at(8, "13:00")),
      };
    });
    expect(results).toEqual({
      tooLate: "fuera_de_plazo",
      done: "no_modificable",
      cancelled: "no_modificable",
      same: "misma_hora",
      unknown: "no_encontrada",
    });

    const past = await asRole(db, "service_role", null, async (tx) => {
      const appt = await appointment(tx, at(9, "10:00"));
      return pgErrorCode(reschedule(tx, appt.public_token, new Date(Date.now() - 60_000).toISOString()));
    });
    expect(past).toBe("22023");
  });

  it("no puede pisar otra cita (exclusion constraint)", async () => {
    const code = await asRole(db, "service_role", null, async (tx) => {
      await appointment(tx, at(10, "10:00"));
      const other = await appointment(tx, at(10, "12:00"));
      return pgErrorCode(reschedule(tx, other.public_token, at(10, "10:15")));
    });
    expect(code).toBe(SQLSTATE.exclusionViolation);
  });

  it.each(["anon", "authenticated"] as const)("%s no puede llamarla", async (role) => {
    const code = await asRole(db, role, role === "authenticated" ? A : null, (tx) =>
      pgErrorCode(tx.query("select public.reschedule_public_appointment(gen_random_uuid(), now() + interval '1 day')")),
    );
    expect(code).toBe(SQLSTATE.insufficientPrivilege);
  });
});

describe("cambiar la hora reinicia los recordatorios", () => {
  it("al mover la cita (incluso el barbero) se borran los 24h/2h, también los automáticos, pero no la reseña", async () => {
    const kinds = await asRole(db, "superuser", null, async (tx) => {
      const appt = await appointment(tx, at(12, "10:00"));
      await tx.query(
        `insert into public.reminder_log (barber_id, appointment_id, kind, status, method, sent_at) values
           ($1, $2, '24h', 'sent', 'auto', now()), ($1, $2, '2h', 'sent', 'manual', now()), ($1, $2, 'review', 'sent', 'manual', now())`,
        [A, appt.id],
      );
      await tx.query("select set_config('role', 'authenticated', true)");
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: A, role: "authenticated" })]);
      await tx.query("update public.appointments set notes = 'otra cosa' where id = $1", [appt.id]);
      const untouched = await tx.query<{ n: number }>("select count(*)::int as n from public.reminder_log where appointment_id = $1", [appt.id]);
      await tx.query("update public.appointments set starts_at = $2 where id = $1", [appt.id, at(12, "15:00")]);
      const left = await tx.query<{ kind: string }>("select kind from public.reminder_log where appointment_id = $1", [appt.id]);
      return { untouched: untouched.rows[0].n, left: left.rows.map((r) => r.kind) };
    });
    expect(kinds).toEqual({ untouched: 3, left: ["review"] });
  });
});

describe("join_public_waitlist", () => {
  const join = (tx: Transaction, args: Partial<{ barber: string; service: string; date: string; name: string; phone: string; note: string | null }> = {}) =>
    tx
      .query<{ added: boolean }>("select public.join_public_waitlist($1, $2, $3, $4, $5, $6) as added", [
        args.barber ?? A,
        args.service ?? CORTE,
        args.date ?? inDays(2),
        args.name ?? "Pedro Soto",
        args.phone ?? "+56933333333",
        args.note === undefined ? "Ojalá en la tarde" : args.note,
      ])
      .then((r) => r.rows[0].added);

  it("cliente nuevo: lo crea con privacidad aceptada y lo anota una sola vez", async () => {
    const result = await asRole(db, "service_role", null, async (tx) => {
      const first = await join(tx);
      const second = await join(tx);
      const rows = await tx.query(
        `select w.note, w.source, c.full_name, c.privacy_accepted_at is not null as privacy
         from public.waitlist_entries w join public.clients c on c.id = w.client_id where c.phone_e164 = '+56933333333'`,
      );
      return { first, second, rows: rows.rows };
    });
    expect(result).toEqual({
      first: true,
      second: false,
      rows: [{ note: "Ojalá en la tarde", source: "public", full_name: "Pedro Soto", privacy: true }],
    });
  });

  it("cliente existente: no le cambia el nombre; el nombre escrito queda en la nota", async () => {
    const row = await asRole(db, "service_role", null, async (tx) => {
      await join(tx, { name: "Impostor", phone: "+56911111111", note: null });
      const result = await tx.query(
        "select c.full_name, w.note from public.waitlist_entries w join public.clients c on c.id = w.client_id where c.id = $1",
        [MATIAS],
      );
      return result.rows[0];
    });
    expect(row).toEqual({ full_name: "Matías Rojas", note: "Nombre escrito: Impostor" });
  });

  it("solo días dentro de la ventana de reserva y servicios activos del barbero", async () => {
    // Una transacción por caso: tras un error, Postgres aborta la transacción entera.
    const codeFor = (args: Parameters<typeof join>[1]) => asRole(db, "service_role", null, (tx) => pgErrorCode(join(tx, args)));
    const codes = {
      yesterday: await codeFor({ date: inDays(-1) }),
      tooFar: await codeFor({ date: inDays(31) }),
      inactive: await codeFor({ service: INACTIVO }),
      otherBarber: await codeFor({ service: CORTE_B }),
    };
    expect(codes).toEqual({ yesterday: "22023", tooFar: "22023", inactive: "23503", otherBarber: "23503" });
  });

  it.each(["anon", "authenticated"] as const)("%s no puede llamarla", async (role) => {
    const code = await asRole(db, role, role === "authenticated" ? A : null, (tx) => pgErrorCode(join(tx)));
    expect(code).toBe(SQLSTATE.insufficientPrivilege);
  });
});

describe("waitlist_entries: RLS y privacidad", () => {
  async function seedEntries(tx: Transaction) {
    await tx.query(
      `insert into public.waitlist_entries (barber_id, client_id, service_id, desired_date) values ($1, $2, $3, $4), ($5, $6, $7, $4)`,
      [A, MATIAS, CORTE, inDays(1), B, CLIENTE_B, CORTE_B],
    );
  }

  it("cada barbero ve y borra solo lo suyo, y no puede anotar clientes de otro", async () => {
    const result = await asRole(db, "superuser", null, async (tx) => {
      await seedEntries(tx);
      await tx.query("select set_config('role', 'authenticated', true)");
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: A, role: "authenticated" })]);
      const seen = await tx.query<{ barber_id: string }>("select barber_id from public.waitlist_entries");
      const removedOther = await tx.query("delete from public.waitlist_entries where barber_id = $1", [B]);
      const notified = await tx.query("update public.waitlist_entries set notified_at = now()");
      return { seen: seen.rows.map((r) => r.barber_id), removedOther: removedOther.affectedRows, notified: notified.affectedRows };
    });
    expect(result).toEqual({ seen: [A], removedOther: 0, notified: 1 });

    const crossCode = await asRole(db, "authenticated", A, (tx) =>
      pgErrorCode(
        tx.query("insert into public.waitlist_entries (barber_id, client_id, service_id, desired_date) values ($1, $2, $3, $4)", [
          A,
          CLIENTE_B,
          CORTE,
          inDays(1),
        ]),
      ),
    );
    expect(crossCode).toBe(SQLSTATE.foreignKeyViolation);
  });

  it("anon no la puede leer", async () => {
    expect(await asRole(db, "anon", null, (tx) => pgErrorCode(tx.query("select * from public.waitlist_entries")))).toBe(
      SQLSTATE.insufficientPrivilege,
    );
  });

  it("anonimizar al cliente borra sus anotaciones", async () => {
    const left = await asRole(db, "superuser", null, async (tx) => {
      await seedEntries(tx);
      await tx.query("select set_config('role', 'authenticated', true)");
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: A, role: "authenticated" })]);
      await tx.query("select public.anonymize_client($1)", [MATIAS]);
      await tx.query("reset role");
      return (await tx.query<{ client_id: string }>("select client_id from public.waitlist_entries")).rows.map((r) => r.client_id);
    });
    expect(left).toEqual([CLIENTE_B]);
  });

  it("el borrado diario quita las anotaciones de días que ya pasaron", async () => {
    const result = await asRole(db, "service_role", null, async (tx) => {
      await tx.query(
        `insert into public.waitlist_entries (barber_id, client_id, service_id, desired_date) values ($1, $2, $3, $4), ($1, $2, $3, $5)`,
        [A, MATIAS, CORTE, inDays(-1), today],
      );
      const purged = await tx.query<{ result: { waitlist_entries: number } }>("select public.purge_expired_data() as result");
      const left = await tx.query<{ d: string }>("select desired_date::text as d from public.waitlist_entries");
      return { purged: purged.rows[0].result.waitlist_entries, left: left.rows.map((r) => r.d) };
    });
    expect(result).toEqual({ purged: 1, left: [today] });
  });
});
