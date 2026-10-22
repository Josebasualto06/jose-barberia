import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { asRole, createTestDb, pgErrorCode, SQLSTATE } from "./harness";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SERVICE = "a0000000-0000-4000-8000-0000000000a1";
const MATIAS = "c0000000-0000-4000-8000-000000000001";
const CON_HORA = "c0000000-0000-4000-8000-000000000002";
const ANTIGUO = "c0000000-0000-4000-8000-000000000003";
const FIEL = "c0000000-0000-4000-8000-000000000004";
const TOKEN = "d0000000-0000-4000-8000-000000000001";

let db: PGlite;

const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

async function appointment(clientId: string, startsAt: string, status: string, extra: { notes?: string; token?: string } = {}) {
  await db.query(
    `insert into public.appointments (barber_id, client_id, service_id, starts_at, ends_at, status, notes, public_token)
     values ($1, $2, $3, $4, $4, $5, $6, coalesce($7::uuid, gen_random_uuid()))`,
    [A, clientId, SERVICE, startsAt, status, extra.notes ?? null, extra.token ?? null],
  );
}

beforeAll(async () => {
  db = await createTestDb();
  await db.query("insert into auth.users (id, email) values ($1, 'a@test.cl'), ($2, 'b@test.cl')", [A, B]);
  await db.query("insert into public.services (id, barber_id, name, price, duration_minutes) values ($1, $2, 'Corte', 10000, 30)", [SERVICE, A]);
  await db.query(
    `insert into public.clients (id, barber_id, full_name, phone_e164, notes, photo_path, is_favorite, privacy_accepted_at, marketing_consent, marketing_consent_at, created_at)
     values ($1, $5, 'Matías Rojas', '+56911111111', 'Prefiere degradado', $6, true, now(), true, now(), now() - interval '2 years'),
            ($2, $5, 'Con Hora', '+56922222222', null, null, false, null, false, null, now()),
            ($3, $5, 'Antiguo', '+56933333333', null, null, false, null, false, null, now() - interval '5 years'),
            ($4, $5, 'Fiel', '+56944444444', null, null, false, null, false, null, now() - interval '1 year')`,
    [MATIAS, CON_HORA, ANTIGUO, FIEL, A, `${A}/${MATIAS}/foto.webp`],
  );
  await appointment(MATIAS, daysFromNow(-30), "completada", { notes: "Nombre escrito al reservar: Mati", token: TOKEN });
  await appointment(CON_HORA, daysFromNow(3), "confirmada");
  await appointment(ANTIGUO, daysFromNow(-4 * 365), "completada");
  await appointment(FIEL, daysFromNow(-60), "completada");
  await appointment(FIEL, daysFromNow(-31), "completada");
}, 60_000);

const anonymize = (tx: Transaction, clientId: string) => tx.query("select public.anonymize_client($1)", [clientId]);

describe("anonymize_client (supresión)", () => {
  it("borra lo que identifica al cliente y conserva sus citas sin notas", async () => {
    const result = await asRole(db, "authenticated", A, async (tx) => {
      await anonymize(tx, MATIAS);
      const client = (await tx.query("select full_name, phone_e164, notes, photo_path, is_favorite, marketing_consent, privacy_accepted_at, anonymized_at is not null as anonymized from public.clients where id = $1", [MATIAS])).rows[0];
      const appointments = (await tx.query("select status, price_charged, notes from public.appointments where client_id = $1", [MATIAS])).rows;
      return { client, appointments };
    });
    expect(result).toEqual({
      client: {
        full_name: "Cliente anonimizado",
        phone_e164: null,
        notes: null,
        photo_path: null,
        is_favorite: false,
        marketing_consent: false,
        privacy_accepted_at: null,
        anonymized: true,
      },
      appointments: [{ status: "completada", price_charged: 10000, notes: null }],
    });
  });

  it("no anonimiza si tiene horas por venir (hay que cancelarlas antes)", async () => {
    const error = await asRole(db, "authenticated", A, (tx) => anonymize(tx, CON_HORA).then(() => null, (e: Error & { code?: string }) => ({ code: e.code, message: e.message })));
    expect(error).toEqual({ code: "P0001", message: "citas_futuras" });
  });

  it("otro barbero no puede anonimizar a mis clientes", async () => {
    expect(await asRole(db, "authenticated", B, (tx) => pgErrorCode(anonymize(tx, MATIAS)))).toBe("P0002");
  });

  it("el teléfono queda libre: el mismo número puede volver como cliente nuevo", async () => {
    const code = await asRole(db, "authenticated", A, async (tx) => {
      await anonymize(tx, MATIAS);
      return pgErrorCode(tx.query("insert into public.clients (barber_id, full_name, phone_e164) values ($1, 'Matías de nuevo', '+56911111111')", [A]));
    });
    expect(code).toBeUndefined();
  });

  it("la BD no permite clientes a medio anonimizar", async () => {
    const codes = await asRole(db, "authenticated", A, async (tx) => {
      await tx.query("savepoint s");
      const noPhone = await pgErrorCode(tx.query("update public.clients set phone_e164 = null where id = $1", [FIEL]));
      await tx.query("rollback to savepoint s");
      const halfDone = await pgErrorCode(tx.query("update public.clients set anonymized_at = now() where id = $1", [FIEL]));
      return { noPhone, halfDone };
    });
    expect(codes).toEqual({ noPhone: SQLSTATE.checkViolation, halfDone: SQLSTATE.checkViolation });
  });
});

describe("clients_past_retention (plazo de conservación)", () => {
  it("lista a quien no tiene contacto hace más del plazo (3 años por defecto)", async () => {
    const ids = await asRole(db, "authenticated", A, async (tx) =>
      (await tx.query<{ client_id: string }>("select client_id from public.clients_past_retention()")).rows.map((row) => row.client_id),
    );
    expect(ids).toEqual([ANTIGUO]);
  });

  it("respeta el plazo que elige el barbero y no vuelve a listar a los anonimizados", async () => {
    const result = await asRole(db, "authenticated", A, async (tx) => {
      await tx.query("update public.barbers set retention_years = 5 where id = $1", [A]);
      const withFive = (await tx.query("select 1 from public.clients_past_retention()")).rows.length;
      await tx.query("update public.barbers set retention_years = 3 where id = $1", [A]);
      await anonymize(tx, ANTIGUO);
      const afterAnonymizing = (await tx.query("select 1 from public.clients_past_retention()")).rows.length;
      return { withFive, afterAnonymizing };
    });
    expect(result).toEqual({ withFive: 0, afterAnonymizing: 0 });
  });

  it("valida el plazo y el correo de privacidad del barbero", async () => {
    const codes = await asRole(db, "authenticated", A, async (tx) => {
      await tx.query("savepoint s");
      const years = await pgErrorCode(tx.query("update public.barbers set retention_years = 0 where id = $1", [A]));
      await tx.query("rollback to savepoint s");
      const badEmail = await pgErrorCode(tx.query("update public.barbers set privacy_email = 'no-es-correo' where id = $1", [A]));
      await tx.query("rollback to savepoint s");
      const goodEmail = await pgErrorCode(tx.query("update public.barbers set privacy_email = 'privacidad@barberia.cl' where id = $1", [A]));
      return { years, badEmail, goodEmail };
    });
    expect(codes).toEqual({ years: SQLSTATE.checkViolation, badEmail: SQLSTATE.checkViolation, goodEmail: undefined });
  });
});

describe("privacy_requests (registro de solicitudes)", () => {
  const insert = (tx: Transaction, barberId: string, extra = "") =>
    tx.query(
      `insert into public.privacy_requests (barber_id, client_id, kind, channel, received_on${extra ? ", status, resolved_on" : ""})
       values ($1, $2, 'supresion', 'correo', current_date${extra})`,
      [barberId, MATIAS],
    );

  it("cada barbero ve solo sus solicitudes", async () => {
    const counts = await asRole(db, "authenticated", A, async (tx) => {
      await insert(tx, A);
      const own = (await tx.query("select 1 from public.privacy_requests")).rows.length;
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: B, role: "authenticated" })]);
      const other = (await tx.query("select 1 from public.privacy_requests")).rows.length;
      return { own, other };
    });
    expect(counts).toEqual({ own: 1, other: 0 });
  });

  it("no se puede registrar a nombre de otro barbero ni con fechas inconsistentes", async () => {
    expect(await asRole(db, "authenticated", B, (tx) => pgErrorCode(insert(tx, A)))).toBe(SQLSTATE.insufficientPrivilege);
    expect(await asRole(db, "authenticated", A, (tx) => pgErrorCode(insert(tx, A, ", 'resuelta', null")))).toBe(SQLSTATE.checkViolation);
  });

  it("sobrevive a la anonimización del cliente", async () => {
    const kept = await asRole(db, "authenticated", A, async (tx) => {
      await insert(tx, A);
      await anonymize(tx, MATIAS);
      return (await tx.query("select kind from public.privacy_requests where client_id = $1", [MATIAS])).rows;
    });
    expect(kept).toEqual([{ kind: "supresion" }]);
  });

  it("anon no tiene acceso", async () => {
    expect(await asRole(db, "anon", null, (tx) => pgErrorCode(tx.query("select * from public.privacy_requests")))).toBe(
      SQLSTATE.insufficientPrivilege,
    );
  });
});

describe("revoke_marketing_by_token (oposición desde el link)", () => {
  it("el servidor quita el permiso de promociones con el token de una cita", async () => {
    const consent = await asRole(db, "service_role", null, async (tx) => {
      const { revoked } = (await tx.query<{ revoked: boolean }>("select public.revoke_marketing_by_token($1) as revoked", [TOKEN])).rows[0];
      const row = (await tx.query("select marketing_consent, marketing_consent_at from public.clients where id = $1", [MATIAS])).rows[0];
      return { revoked, row };
    });
    expect(consent).toEqual({ revoked: true, row: { marketing_consent: false, marketing_consent_at: null } });
  });

  it.each(["anon", "authenticated"] as const)("%s no puede llamarla directo", async (role) => {
    const code = await asRole(db, role, role === "authenticated" ? A : null, (tx) =>
      pgErrorCode(tx.query("select public.revoke_marketing_by_token($1)", [TOKEN])),
    );
    expect(code).toBe(SQLSTATE.insufficientPrivilege);
  });
});

describe("stats_overdue_clients", () => {
  it("no sugiere escribirle a clientes bloqueados ni anonimizados", async () => {
    const ids = await asRole(db, "authenticated", A, async (tx) => {
      const list = async () => (await tx.query<{ client_id: string }>("select client_id from public.stats_overdue_clients()")).rows.map((r) => r.client_id);
      const before = await list();
      await tx.query("update public.clients set blocked_at = now() where id = $1", [FIEL]);
      await anonymize(tx, ANTIGUO);
      return { before, after: await list() };
    });
    expect(ids.before).toEqual(expect.arrayContaining([FIEL, ANTIGUO]));
    expect(ids.after).not.toContain(FIEL);
    expect(ids.after).not.toContain(ANTIGUO);
  });
});
