import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { asRole, createTestDb, pgErrorCode, SQLSTATE } from "./harness";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await db.query("insert into auth.users (id, email) values ($1, 'a@test.cl'), ($2, 'b@test.cl')", [A, B]);
}, 60_000);

describe("interruptor ml_enabled", () => {
  it("parte apagado", async () => {
    const { rows } = await db.query<{ ml_enabled: boolean }>("select ml_enabled from public.barbers order by id");
    expect(rows.map((row) => row.ml_enabled)).toEqual([false, false]);
  });

  it("cada barbero enciende el suyo, no el de otro", async () => {
    const changed = await asRole(db, "authenticated", A, async (tx) => {
      const own = await tx.query("update public.barbers set ml_enabled = true where id = $1", [A]);
      const other = await tx.query("update public.barbers set ml_enabled = true where id = $1", [B]);
      return [own.affectedRows, other.affectedRows];
    });
    expect(changed).toEqual([1, 0]);
  });

  it("encenderlo no da permiso para escribir resultados de ML (solo el job con service_role)", async () => {
    const code = await asRole(db, "authenticated", A, (tx) =>
      pgErrorCode(tx.query("insert into public.ml_runs (barber_id, model_name, version, n_samples, promoted) values ($1, 'noshow', 'x', 1, true)", [A])),
    );
    expect(code).toBe(SQLSTATE.insufficientPrivilege);
  });
});

describe("contrato con data-science: una corrida promovida por barbero y modelo", () => {
  it("una segunda promovida choca; hay que bajar la anterior primero (como hace store.py)", async () => {
    await db.query("insert into public.ml_runs (barber_id, model_name, version, n_samples, promoted) values ($1, 'demand', 'v1', 10, true)", [A]);
    const insertPromoted = () =>
      db.query("insert into public.ml_runs (barber_id, model_name, version, n_samples, promoted) values ($1, 'demand', 'v2', 10, true)", [A]);
    expect(await pgErrorCode(insertPromoted())).toBe(SQLSTATE.uniqueViolation);

    await db.query("update public.ml_runs set promoted = false where barber_id = $1 and model_name = 'demand' and promoted", [A]);
    await insertPromoted();
    // Otro barbero puede tener su propia promovida del mismo modelo.
    await db.query("insert into public.ml_runs (barber_id, model_name, version, n_samples, promoted) values ($1, 'demand', 'v1', 10, true)", [B]);
    const { rows } = await db.query<{ barber_id: string; version: string }>(
      "select barber_id, version from public.ml_runs where promoted order by barber_id",
    );
    expect(rows).toEqual([
      { barber_id: A, version: "v2" },
      { barber_id: B, version: "v1" },
    ]);
  });
});
