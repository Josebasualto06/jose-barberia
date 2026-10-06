import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { asRole, createTestDb, pgErrorCode, SQLSTATE } from "./harness";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

type Block = { weekday: number; opens: string; closes: string };

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await db.query("insert into auth.users (id, email) values ($1, 'a@test.cl'), ($2, 'b@test.cl')", [A, B]);
  await db.query(
    `insert into public.business_hours (barber_id, weekday, opens, closes) values
       ($1, 1, '10:00', '14:00'), ($2, 3, '09:00', '18:00')`,
    [A, B],
  );
}, 60_000);

const setHours = (blocks: Block[] | unknown) => (tx: Transaction) =>
  tx.query("select public.set_business_hours($1::jsonb)", [JSON.stringify(blocks)]);

const hoursOf = (barberId: string) =>
  db.query<{ weekday: number; opens: string; closes: string }>(
    "select weekday, opens::text, closes::text from public.business_hours where barber_id = $1 order by weekday, opens",
    [barberId],
  );

describe("set_business_hours", () => {
  it("reemplaza el horario completo del barbero que llama", async () => {
    const result = await asRole(db, "authenticated", A, async (tx) => {
      await setHours([
        { weekday: 1, opens: "10:00", closes: "13:00" },
        { weekday: 1, opens: "14:00", closes: "19:00" },
        { weekday: 6, opens: "10:00", closes: "15:00" },
      ])(tx);
      return tx.query<{ weekday: number; opens: string; closes: string }>(
        "select weekday, opens::text, closes::text from public.business_hours order by weekday, opens",
      );
    });
    expect(result.rows).toEqual([
      { weekday: 1, opens: "10:00:00", closes: "13:00:00" },
      { weekday: 1, opens: "14:00:00", closes: "19:00:00" },
      { weekday: 6, opens: "10:00:00", closes: "15:00:00" },
    ]);
  });

  it("es atómico: si el horario nuevo es inválido, el anterior queda intacto", async () => {
    // Transacción que SÍ confirma si no hay error (como una llamada real vía API):
    // detecta, por ejemplo, un manejador de excepciones que dejara el delete confirmado.
    const code = await pgErrorCode(
      db.transaction(async (tx) => {
        await tx.query("select set_config('role', 'authenticated', true)");
        await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: A })]);
        await setHours([
          { weekday: 2, opens: "10:00", closes: "14:00" },
          { weekday: 2, opens: "13:00", closes: "18:00" },
        ])(tx);
      }),
    );
    expect(code).toBe(SQLSTATE.exclusionViolation);
    expect((await hoursOf(A)).rows).toEqual([{ weekday: 1, opens: "10:00:00", closes: "14:00:00" }]);
  });

  it("solo afecta al barbero de la sesión", async () => {
    // Se verifica DENTRO de la transacción: asRole revierte al final y eso
    // ocultaría un borrado indebido de las filas de B.
    const counts = await asRole(db, "authenticated", A, async (tx) => {
      await setHours([])(tx);
      await tx.exec("reset role");
      return tx.query<{ a: number; b: number }>(
        `select count(*) filter (where barber_id = $1)::int as a,
                count(*) filter (where barber_id = $2)::int as b
         from public.business_hours`,
        [A, B],
      );
    });
    expect(counts.rows[0]).toEqual({ a: 0, b: 1 });
  });

  it("rechaza datos que no son una lista", async () => {
    const code = await pgErrorCode(asRole(db, "authenticated", A, setHours({ weekday: 1 })));
    expect(code).toBe("22023");
  });

  it("anon no puede ejecutarla", async () => {
    const code = await pgErrorCode(asRole(db, "anon", null, setHours([])));
    expect(code).toBe(SQLSTATE.insufficientPrivilege);
  });
});
