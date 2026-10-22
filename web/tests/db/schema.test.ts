import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { asRole, createTestDb, pgErrorCode, SQLSTATE } from "./harness";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const SERVICE_A = "a0000000-0000-4000-8000-000000000001";
const CLIENT_A = "a0000000-0000-4000-8000-000000000002";
const APPT_A = "a0000000-0000-4000-8000-000000000003";
const RUN_A = "a0000000-0000-4000-8000-000000000004";
const INSIGHT_A = "a0000000-0000-4000-8000-000000000005";
const SERVICE_B = "b0000000-0000-4000-8000-000000000001";
const CLIENT_B = "b0000000-0000-4000-8000-000000000002";
const APPT_B = "b0000000-0000-4000-8000-000000000003";

// Servicio A: 30 min + buffer de 10 min => la cita de A ocupa 13:00-13:40 UTC.
const APPT_START = "2026-10-05T13:00:00Z";

let db: PGlite;
let publicTables: string[];

beforeAll(async () => {
  db = await createTestDb();

  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data) values
       ($1, 'a@test.cl', '{"full_name": "José A", "business_name": "JB Barbería"}'),
       ($2, 'b@test.cl', '{}')`,
    [A, B],
  );
  await db.query("update public.barbers set buffer_minutes = 10 where id = $1", [A]);
  await db.query(
    `insert into public.services (id, barber_id, name, price, duration_minutes) values
       ($1, $2, 'Corte', 10000, 30),
       ($3, $4, 'Corte B', 12000, 45)`,
    [SERVICE_A, A, SERVICE_B, B],
  );
  await db.query(
    `insert into public.clients (id, barber_id, full_name, phone_e164) values
       ($1, $2, 'Cliente A', '+56911111111'),
       ($3, $4, 'Cliente B', '+56922222222')`,
    [CLIENT_A, A, CLIENT_B, B],
  );
  await db.query(
    `insert into public.appointments (id, barber_id, client_id, service_id, starts_at, ends_at) values
       ($1, $2, $3, $4, $5, $5),
       ($6, $7, $8, $9, $5, $5)`,
    [APPT_A, A, CLIENT_A, SERVICE_A, APPT_START, APPT_B, B, CLIENT_B, SERVICE_B],
  );
  await db.query(
    `insert into public.ml_runs (id, barber_id, model_name, version, n_samples) values ($1, $2, 'demand', 'v1', 120)`,
    [RUN_A, A],
  );
  await db.query(
    `insert into public.ml_insights (id, barber_id, run_id, kind, message, n_samples, confidence)
     values ($1, $2, $3, 'ocupacion', 'Los jueves 18-20 h están llenos', 40, 0.8)`,
    [INSIGHT_A, A, RUN_A],
  );

  const tables = await db.query<{ tablename: string }>(
    "select tablename from pg_tables where schemaname = 'public' order by tablename",
  );
  publicTables = tables.rows.map((row) => row.tablename);
}, 60_000);

describe("estructura", () => {
  it("todas las tablas de public tienen RLS activo", async () => {
    const result = await db.query<{ relname: string }>(
      `select c.relname from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`,
    );
    expect(result.rows).toEqual([]);
    expect(publicTables.length).toBeGreaterThanOrEqual(13);
  });

  it("el tipo de rango horario y sus funciones no quedan en public (PostgREST los expondría como RPC)", async () => {
    const result = await db.query<{ name: string }>(
      `select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in ('timerange', 'timemultirange', 'time_subtype_diff')
       union all
       select t.typname from pg_type t join pg_namespace n on n.oid = t.typnamespace
       where n.nspname = 'public' and t.typname in ('timerange', 'timemultirange')`,
    );
    expect(result.rows).toEqual([]);
  });

  it("crear un usuario de Auth crea su barbero con slug provisional válido", async () => {
    const result = await db.query<{ slug: string; full_name: string; business_name: string }>(
      "select slug, full_name, business_name from public.barbers where id = $1",
      [A],
    );
    expect(result.rows[0]).toEqual({
      slug: "barberia-aaaaaaaaaaaa",
      full_name: "José A",
      business_name: "JB Barbería",
    });
  });
});

describe("anon está completamente cerrado", () => {
  it("no puede leer ninguna tabla de public", async () => {
    const readable: string[] = [];
    for (const table of publicTables) {
      const code = await pgErrorCode(
        asRole(db, "anon", null, (tx) => tx.query(`select 1 from public.${table} limit 1`)),
      );
      if (code !== SQLSTATE.insufficientPrivilege) readable.push(table);
    }
    expect(readable).toEqual([]);
  });

  it("no puede insertar", async () => {
    const code = await pgErrorCode(
      asRole(db, "anon", null, (tx) =>
        tx.query(
          "insert into public.clients (barber_id, full_name, phone_e164) values ($1, 'x', '+56933333333')",
          [A],
        ),
      ),
    );
    expect(code).toBe(SQLSTATE.insufficientPrivilege);
  });
});

describe("aislamiento entre barberos (RLS)", () => {
  it("cada barbero solo ve sus propias filas", async () => {
    for (const table of ["services", "clients", "appointments", "ml_runs", "ml_insights"]) {
      const counts = await asRole(db, "authenticated", A, (tx) =>
        tx.query<{ own: number; foreign: number }>(
          `select count(*) filter (where barber_id = $1)::int as own,
                  count(*) filter (where barber_id <> $1)::int as foreign
           from public.${table}`,
          [A],
        ),
      );
      expect(counts.rows[0], table).toEqual({ own: 1, foreign: 0 });
    }

    const barbers = await asRole(db, "authenticated", A, (tx) =>
      tx.query<{ id: string }>("select id from public.barbers"),
    );
    expect(barbers.rows).toEqual([{ id: A }]);

    const bSeesMl = await asRole(db, "authenticated", B, (tx) =>
      tx.query<{ n: number }>("select count(*)::int as n from public.ml_runs"),
    );
    expect(bSeesMl.rows[0]?.n).toBe(0);
  });

  it("no puede crear filas a nombre de otro barbero", async () => {
    const code = await pgErrorCode(
      asRole(db, "authenticated", A, (tx) =>
        tx.query(
          "insert into public.clients (barber_id, full_name, phone_e164) values ($1, 'Intruso', '+56933333333')",
          [B],
        ),
      ),
    );
    expect(code).toBe(SQLSTATE.insufficientPrivilege);
  });

  it("no puede editar ni borrar filas ajenas (quedan invisibles)", async () => {
    const affected = await asRole(db, "authenticated", A, async (tx) => {
      const update = await tx.query("update public.clients set full_name = 'Hackeado' where id = $1", [
        CLIENT_B,
      ]);
      const remove = await tx.query("delete from public.appointments where id = $1", [APPT_B]);
      const barber = await tx.query("update public.barbers set business_name = 'x' where id = $1", [B]);
      return [update.affectedRows, remove.affectedRows, barber.affectedRows];
    });
    expect(affected).toEqual([0, 0, 0]);
  });

  it("no puede traspasar una fila propia a otro barbero", async () => {
    const code = await pgErrorCode(
      asRole(db, "authenticated", A, (tx) =>
        tx.query("update public.clients set barber_id = $1 where id = $2", [B, CLIENT_A]),
      ),
    );
    expect(code).toBe(SQLSTATE.insufficientPrivilege);
  });

  it("no puede agendar una cita propia usando el cliente de otro barbero (FK compuesta)", async () => {
    const code = await pgErrorCode(
      asRole(db, "authenticated", A, (tx) =>
        tx.query(
          `insert into public.appointments (barber_id, client_id, service_id, starts_at, ends_at)
           values ($1, $2, $3, '2026-10-06T13:00:00Z', '2026-10-06T13:30:00Z')`,
          [A, CLIENT_B, SERVICE_A],
        ),
      ),
    );
    expect(code).toBe(SQLSTATE.foreignKeyViolation);
  });

  it("no puede usar un servicio de otro barbero", async () => {
    const code = await pgErrorCode(
      asRole(db, "authenticated", A, (tx) =>
        tx.query(
          `insert into public.appointments (barber_id, client_id, service_id, starts_at, ends_at)
           values ($1, $2, $3, '2026-10-06T13:00:00Z', '2026-10-06T13:30:00Z')`,
          [A, CLIENT_A, SERVICE_B],
        ),
      ),
    );
    expect(code).toBe(SQLSTATE.foreignKeyViolation);
  });

  it("no puede modificar columnas protegidas de su propio barbero", async () => {
    const code = await pgErrorCode(
      asRole(db, "authenticated", A, (tx) =>
        tx.query("update public.barbers set created_at = now() - interval '1 year' where id = $1", [A]),
      ),
    );
    expect(code).toBe(SQLSTATE.insufficientPrivilege);
  });

  it("no puede hacer TRUNCATE (RLS no cubre TRUNCATE)", async () => {
    const code = await pgErrorCode(
      asRole(db, "authenticated", A, (tx) => tx.query("truncate public.clients cascade")),
    );
    expect(code).toBe(SQLSTATE.insufficientPrivilege);
  });
});

describe("citas: traslapes y reglas", () => {
  const insertAppt = (startsAt: string) => (tx: Transaction) =>
    tx.query<{ ends_at: Date }>(
      `insert into public.appointments (barber_id, client_id, service_id, starts_at, ends_at)
       values ($1, $2, $3, $4, $4) returning ends_at`,
      [A, CLIENT_A, SERVICE_A, startsAt],
    );

  it("rechaza una cita que se traslapa (incluido el buffer)", async () => {
    const code = await pgErrorCode(
      asRole(db, "authenticated", A, insertAppt("2026-10-05T13:35:00Z")),
    );
    expect(code).toBe(SQLSTATE.exclusionViolation);
  });

  it("permite una cita pegada justo al final de la anterior", async () => {
    const result = await asRole(db, "authenticated", A, insertAppt("2026-10-05T13:40:00Z"));
    expect(result.rows[0]?.ends_at.toISOString()).toBe("2026-10-05T14:20:00.000Z");
  });

  it("ends_at lo calcula la BD (duración + buffer), ignorando lo que envía el cliente", async () => {
    const result = await asRole(db, "authenticated", A, (tx) =>
      tx.query<{ ends_at: Date }>(
        `insert into public.appointments (barber_id, client_id, service_id, starts_at, ends_at)
         values ($1, $2, $3, '2026-10-07T13:00:00Z', '2026-10-07T13:01:00Z') returning ends_at`,
        [A, CLIENT_A, SERVICE_A],
      ),
    );
    expect(result.rows[0]?.ends_at.toISOString()).toBe("2026-10-07T13:40:00.000Z");
  });

  it("ends_at no se puede acortar editándolo directamente", async () => {
    const result = await asRole(db, "authenticated", A, (tx) =>
      tx.query<{ ends_at: Date }>(
        "update public.appointments set ends_at = starts_at + interval '1 minute' where id = $1 returning ends_at",
        [APPT_A],
      ),
    );
    expect(result.rows[0]?.ends_at.toISOString()).toBe("2026-10-05T13:40:00.000Z");
  });

  it("una cita cancelada libera el horario y registra cancelled_at", async () => {
    const outcome = await asRole(db, "authenticated", A, async (tx) => {
      const cancelled = await tx.query<{ cancelled_at: Date | null }>(
        "update public.appointments set status = 'cancelada' where id = $1 returning cancelled_at",
        [APPT_A],
      );
      await insertAppt(APPT_START)(tx);
      return cancelled.rows[0]?.cancelled_at;
    });
    expect(outcome).toBeInstanceOf(Date);
  });

  it("reactivar una cita cancelada limpia cancelled_at", async () => {
    const result = await asRole(db, "authenticated", A, async (tx) => {
      await tx.query("update public.appointments set status = 'cancelada' where id = $1", [APPT_A]);
      return tx.query<{ cancelled_at: Date | null }>(
        "update public.appointments set status = 'confirmada' where id = $1 returning cancelled_at",
        [APPT_A],
      );
    });
    expect(result.rows[0]?.cancelled_at).toBeNull();
  });

  it("dos barberos distintos sí pueden tener citas a la misma hora", async () => {
    const result = await db.query<{ n: number }>(
      "select count(*)::int as n from public.appointments where starts_at = $1",
      [APPT_START],
    );
    expect(result.rows[0]?.n).toBe(2);
  });

  it("rechaza estados inválidos", async () => {
    const code = await pgErrorCode(
      asRole(db, "authenticated", A, (tx) =>
        tx.query("update public.appointments set status = 'no-show' where id = $1", [APPT_A]),
      ),
    );
    expect(code).toBe(SQLSTATE.checkViolation);
  });
});

describe("clientes", () => {
  const insertClient = (barberId: string, phone: string) =>
    asRole(db, "authenticated", barberId, (tx) =>
      tx.query("insert into public.clients (barber_id, full_name, phone_e164) values ($1, 'Nuevo', $2)", [
        barberId,
        phone,
      ]),
    );

  it.each(["+56 9 1234 5678", "912345678", "+0912345678", "+56"])(
    "rechaza teléfonos que no son E.164: %s",
    async (phone) => {
      expect(await pgErrorCode(insertClient(A, phone))).toBe(SQLSTATE.checkViolation);
    },
  );

  it("no permite el mismo teléfono dos veces para un barbero", async () => {
    expect(await pgErrorCode(insertClient(A, "+56911111111"))).toBe(SQLSTATE.uniqueViolation);
  });

  it("sí permite el mismo teléfono en barberos distintos", async () => {
    expect(await pgErrorCode(insertClient(B, "+56911111111"))).toBeUndefined();
  });

  it("marketing_consent exige fecha de consentimiento", async () => {
    const code = await pgErrorCode(
      asRole(db, "authenticated", A, (tx) =>
        tx.query("update public.clients set marketing_consent = true where id = $1", [CLIENT_A]),
      ),
    );
    expect(code).toBe(SQLSTATE.checkViolation);
  });
});

describe("horarios de atención", () => {
  it("permite bloques separados (pausa de almuerzo) y rechaza bloques traslapados", async () => {
    const code = await pgErrorCode(
      asRole(db, "authenticated", A, async (tx) => {
        await tx.query(
          `insert into public.business_hours (barber_id, weekday, opens, closes) values
             ($1, 1, '10:00', '14:00'), ($1, 1, '15:00', '19:00'), ($1, 2, '13:00', '16:00')`,
          [A],
        );
        await tx.query(
          "insert into public.business_hours (barber_id, weekday, opens, closes) values ($1, 1, '13:00', '16:00')",
          [A],
        );
      }),
    );
    expect(code).toBe(SQLSTATE.exclusionViolation);
  });
});

describe("tablas escritas solo por el servidor", () => {
  it("el barbero no puede escribir resultados de ML", async () => {
    const code = await pgErrorCode(
      asRole(db, "authenticated", A, (tx) =>
        tx.query(
          "insert into public.ml_runs (barber_id, model_name, version, n_samples) values ($1, 'x', 'v9', 1)",
          [A],
        ),
      ),
    );
    expect(code).toBe(SQLSTATE.insufficientPrivilege);
  });

  it("el barbero puede descartar un insight, pero no reescribirlo", async () => {
    const dismissed = await asRole(db, "authenticated", A, (tx) =>
      tx.query("update public.ml_insights set dismissed = true where id = $1", [INSIGHT_A]),
    );
    expect(dismissed.affectedRows).toBe(1);

    const code = await pgErrorCode(
      asRole(db, "authenticated", A, (tx) =>
        tx.query("update public.ml_insights set message = 'inventado' where id = $1", [INSIGHT_A]),
      ),
    );
    expect(code).toBe(SQLSTATE.insufficientPrivilege);
  });

  it("reminder_log: el barbero no escribe y un recordatorio no se registra dos veces", async () => {
    const barberCode = await pgErrorCode(
      asRole(db, "authenticated", A, (tx) =>
        tx.query("insert into public.reminder_log (barber_id, appointment_id, kind) values ($1, $2, '24h')", [
          A,
          APPT_A,
        ]),
      ),
    );
    expect(barberCode).toBe(SQLSTATE.insufficientPrivilege);

    const duplicateCode = await pgErrorCode(
      asRole(db, "service_role", null, async (tx) => {
        const insert = "insert into public.reminder_log (barber_id, appointment_id, kind) values ($1, $2, '24h')";
        await tx.query(insert, [A, APPT_A]);
        await tx.query(insert, [A, APPT_A]);
      }),
    );
    expect(duplicateCode).toBe(SQLSTATE.uniqueViolation);
  });

  it("service_role ve los datos de todos los barberos", async () => {
    const result = await asRole(db, "service_role", null, (tx) =>
      tx.query<{ n: number }>("select count(*)::int as n from public.clients"),
    );
    expect(result.rows[0]?.n).toBe(2);
  });
});

describe("borrado de cuenta", () => {
  it("eliminar el usuario de Auth borra en cascada todos sus datos y no toca los de otros", async () => {
    const counts = await asRole(db, "superuser", null, async (tx) => {
      await tx.query("delete from auth.users where id = $1", [A]);
      return tx.query<{ own: number; other: number }>(
        `select
           (select count(*) from public.barbers where id = $1)
           + (select count(*) from public.clients where barber_id = $1)
           + (select count(*) from public.appointments where barber_id = $1)
           + (select count(*) from public.ml_runs where barber_id = $1) as own,
           (select count(*) from public.appointments where barber_id = $2)::int as other`,
        [A, B],
      );
    });
    expect(Number(counts.rows[0]?.own)).toBe(0);
    expect(counts.rows[0]?.other).toBe(1);
  });
});
