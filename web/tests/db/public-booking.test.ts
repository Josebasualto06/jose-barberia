import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { addDaysToDate, utcToZonedParts, zonedToUtc } from "../../src/lib/time";

import { asRole, createTestDb, pgErrorCode, SQLSTATE } from "./harness";

const TZ = "America/Santiago";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CORTE = "a0000000-0000-4000-8000-0000000000a1";
const INACTIVO = "a0000000-0000-4000-8000-0000000000a2";
const SERVICIO_DE_B = "b0000000-0000-4000-8000-0000000000b1";
const IP = "a".repeat(64);
const OTRA_IP = "b".repeat(64);
const tomorrow = addDaysToDate(utcToZonedParts(new Date(), TZ).date, 1);
const at = (time: string) => zonedToUtc(tomorrow, time, TZ).toISOString();

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await db.query("insert into auth.users (id, email) values ($1, 'a@test.cl'), ($2, 'b@test.cl')", [A, B]);
  await db.query(
    `insert into public.services (id, barber_id, name, price, duration_minutes, active) values
       ($1, $4, 'Corte', 12000, 30, true), ($2, $4, 'Viejo', 9000, 30, false), ($3, $5, 'Corte B', 8000, 30, true)`,
    [CORTE, INACTIVO, SERVICIO_DE_B, A, B],
  );
  await db.query("insert into public.clients (barber_id, full_name, phone_e164) values ($1, 'Matías Rojas', '+56911111111')", [A]);
}, 60_000);

type BookArgs = { service?: string; startsAt?: string; name?: string; phone?: string; marketing?: boolean; barber?: string };

function book(tx: Transaction, args: BookArgs = {}) {
  return tx.query<{ token: string }>("select public.book_public_appointment($1, $2, $3, $4, $5, $6) as token", [
    args.barber ?? A,
    args.service ?? CORTE,
    args.startsAt ?? at("10:00"),
    args.name ?? "Pedro Soto",
    args.phone ?? "+56922222222",
    args.marketing ?? false,
  ]);
}

describe("permisos", () => {
  it.each(["anon", "authenticated"] as const)("%s no puede ejecutar las funciones de reserva pública", async (role) => {
    const userId = role === "authenticated" ? A : null;
    expect(await asRole(db, role, userId, (tx) => pgErrorCode(book(tx)))).toBe(SQLSTATE.insufficientPrivilege);
    expect(
      await asRole(db, role, userId, (tx) => pgErrorCode(tx.query("select public.register_booking_attempt($1, $2, 60, 5)", [A, IP]))),
    ).toBe(SQLSTATE.insufficientPrivilege);
    expect(
      await asRole(db, role, userId, (tx) => pgErrorCode(tx.query("select public.cancel_public_appointment(gen_random_uuid())"))),
    ).toBe(SQLSTATE.insufficientPrivilege);
  });

  it("el barbero no puede leer los intentos (IP seudonimizada)", async () => {
    expect(await asRole(db, "authenticated", A, (tx) => pgErrorCode(tx.query("select * from public.booking_attempts")))).toBe(
      SQLSTATE.insufficientPrivilege,
    );
  });
});

describe("book_public_appointment", () => {
  it("cliente nuevo: lo crea con privacidad aceptada y deja la cita pendiente, web y con precio congelado", async () => {
    const row = await asRole(db, "service_role", null, async (tx) => {
      const { token } = (await book(tx)).rows[0];
      const result = await tx.query(
        `select a.status, a.source, a.price_charged, a.notes, c.full_name, c.privacy_accepted_at is not null as privacy, c.marketing_consent
         from public.appointments a join public.clients c on c.id = a.client_id where a.public_token = $1`,
        [token],
      );
      return result.rows[0];
    });
    expect(row).toEqual({
      status: "pendiente",
      source: "public",
      price_charged: 12000,
      notes: null,
      full_name: "Pedro Soto",
      privacy: true,
      marketing_consent: false,
    });
  });

  it("cliente existente: no le cambia el nombre y anota el nombre escrito en la cita", async () => {
    const row = await asRole(db, "service_role", null, async (tx) => {
      const { token } = (await book(tx, { name: "Otro Nombre", phone: "+56911111111" })).rows[0];
      const result = await tx.query<{ full_name: string; notes: string; clients: number }>(
        `select c.full_name, a.notes, (select count(*)::int from public.clients where barber_id = $2) as clients
         from public.appointments a join public.clients c on c.id = a.client_id where a.public_token = $1`,
        [token, A],
      );
      return result.rows[0];
    });
    expect(row).toEqual({ full_name: "Matías Rojas", notes: "Nombre escrito al reservar: Otro Nombre", clients: 1 });
  });

  it("marketing: lo activa si se marca y nunca lo revoca desde el formulario", async () => {
    const consent = await asRole(db, "service_role", null, async (tx) => {
      await book(tx, { phone: "+56911111111", name: "Matías Rojas", marketing: true });
      await book(tx, { phone: "+56911111111", name: "Matías Rojas", marketing: false, startsAt: at("12:00") });
      const result = await tx.query("select marketing_consent, marketing_consent_at is not null as has_date from public.clients where phone_e164 = '+56911111111'");
      return result.rows[0];
    });
    expect(consent).toEqual({ marketing_consent: true, has_date: true });
  });

  it("una hora ya tomada devuelve 23P01 (la BD es el árbitro final)", async () => {
    const code = await asRole(db, "service_role", null, async (tx) => {
      await book(tx);
      return pgErrorCode(book(tx, { phone: "+56933333333", startsAt: at("10:15") }));
    });
    expect(code).toBe(SQLSTATE.exclusionViolation);
  });

  it.each([
    ["inactivo", { service: INACTIVO }],
    ["de otro barbero", { service: SERVICIO_DE_B }],
  ])("rechaza un servicio %s", async (_label, args) => {
    expect(await asRole(db, "service_role", null, (tx) => pgErrorCode(book(tx, args)))).toBe(SQLSTATE.foreignKeyViolation);
  });

  it("rechaza una hora pasada", async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    expect(await asRole(db, "service_role", null, (tx) => pgErrorCode(book(tx, { startsAt: past })))).toBe("22023");
  });
});

describe("register_booking_attempt", () => {
  it("permite hasta el máximo por IP y barbero en la ventana", async () => {
    const results = await asRole(db, "service_role", null, async (tx) => {
      const attempt = async (barber: string, ip: string) =>
        (await tx.query<{ ok: boolean }>("select public.register_booking_attempt($1, $2, 60, 3) as ok", [barber, ip])).rows[0].ok;
      const same = [await attempt(A, IP), await attempt(A, IP), await attempt(A, IP), await attempt(A, IP)];
      return { same, otherIp: await attempt(A, OTRA_IP), otherBarber: await attempt(B, IP) };
    });
    expect(results).toEqual({ same: [true, true, true, false], otherIp: true, otherBarber: true });
  });

  it("borra los intentos de más de un día", async () => {
    const remaining = await asRole(db, "service_role", null, async (tx) => {
      await tx.query("insert into public.booking_attempts (barber_id, ip_hash, created_at) values ($1, $2, now() - interval '25 hours')", [A, IP]);
      await tx.query("select public.register_booking_attempt($1, $2, 60, 3)", [A, OTRA_IP]);
      return (await tx.query<{ n: number }>("select count(*)::int as n from public.booking_attempts where ip_hash = $1", [IP])).rows[0].n;
    });
    expect(remaining).toBe(0);
  });
});

describe("cancel_public_appointment", () => {
  const cancel = (tx: Transaction, token: string) =>
    tx.query<{ result: string }>("select public.cancel_public_appointment($1) as result", [token]).then((r) => r.rows[0].result);

  it("cancela con anticipación, anota quién canceló y no cancela dos veces", async () => {
    const outcome = await asRole(db, "service_role", null, async (tx) => {
      const { token } = (await book(tx)).rows[0];
      const first = await cancel(tx, token);
      const second = await cancel(tx, token);
      const row = (await tx.query("select status, notes from public.appointments where public_token = $1", [token])).rows[0];
      return { first, second, row };
    });
    expect(outcome).toEqual({
      first: "cancelada",
      second: "ya_cancelada",
      row: { status: "cancelada", notes: "Cancelada por el cliente desde su link." },
    });
  });

  it("no cancela dentro del plazo de aviso del barbero (2 h por defecto)", async () => {
    const result = await asRole(db, "service_role", null, async (tx) => {
      const { token } = (await book(tx, { startsAt: new Date(Date.now() + 60 * 60_000).toISOString() })).rows[0];
      return cancel(tx, token);
    });
    expect(result).toBe("fuera_de_plazo");
  });

  it("no cancela una cita ya atendida ni un token inexistente", async () => {
    const results = await asRole(db, "service_role", null, async (tx) => {
      const { token } = (await book(tx)).rows[0];
      await tx.query("update public.appointments set status = 'completada' where public_token = $1", [token]);
      return [await cancel(tx, token), await cancel(tx, "00000000-0000-4000-8000-000000000000")];
    });
    expect(results).toEqual(["no_cancelable", "no_encontrada"]);
  });
});
