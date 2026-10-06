import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { asRole, createTestDb, pgErrorCode, SQLSTATE } from "./harness";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CLIENT_A = "a0000000-0000-4000-8000-000000000002";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await db.query("insert into auth.users (id, email) values ($1, 'a@test.cl'), ($2, 'b@test.cl')", [A, B]);
  await db.query(
    "insert into public.clients (id, barber_id, full_name, phone_e164) values ($1, $2, 'Cliente A', '+56911111111')",
    [CLIENT_A, A],
  );
  await db.query(
    `insert into storage.objects (bucket_id, name) values
       ('client-photos', $1), ('client-photos', $2)`,
    [`${A}/${CLIENT_A}/foto.webp`, `${B}/otro/foto.webp`],
  );
}, 60_000);

const insertObject = (name: string) => (tx: Transaction) =>
  tx.query("insert into storage.objects (bucket_id, name) values ('client-photos', $1)", [name]);

describe("bucket client-photos", () => {
  it("existe y es privado", async () => {
    const result = await db.query<{ public: boolean; file_size_limit: number }>(
      "select public, file_size_limit::int from storage.buckets where id = 'client-photos'",
    );
    expect(result.rows).toEqual([{ public: false, file_size_limit: 1048576 }]);
  });

  it("cada barbero solo ve las fotos de su carpeta", async () => {
    const seen = await asRole(db, "authenticated", A, (tx) =>
      tx.query<{ name: string }>("select name from storage.objects where bucket_id = 'client-photos'"),
    );
    expect(seen.rows.map((row) => row.name)).toEqual([`${A}/${CLIENT_A}/foto.webp`]);
  });

  it("puede subir a su carpeta pero no a la de otro barbero", async () => {
    expect(await pgErrorCode(asRole(db, "authenticated", A, insertObject(`${A}/${CLIENT_A}/nueva.webp`)))).toBeUndefined();
    expect(await pgErrorCode(asRole(db, "authenticated", A, insertObject(`${B}/x/intrusa.webp`)))).toBe(
      SQLSTATE.insufficientPrivilege,
    );
  });

  it("no puede borrar fotos de otro barbero", async () => {
    const deleted = await asRole(db, "authenticated", A, async (tx) => {
      const result = await tx.query("delete from storage.objects where name like $1", [`${B}/%`]);
      return result.affectedRows;
    });
    expect(deleted).toBe(0);
  });

  it("anon no ve ninguna foto", async () => {
    const seen = await asRole(db, "anon", null, (tx) =>
      tx.query<{ n: number }>("select count(*)::int as n from storage.objects"),
    );
    expect(seen.rows[0]?.n).toBe(0);
  });
});

describe("clients.photo_path", () => {
  it("solo puede apuntar a la carpeta del propio barbero", async () => {
    const own = await pgErrorCode(
      asRole(db, "authenticated", A, (tx) =>
        tx.query("update public.clients set photo_path = $1 where id = $2", [`${A}/${CLIENT_A}/foto.webp`, CLIENT_A]),
      ),
    );
    expect(own).toBeUndefined();

    const foreign = await pgErrorCode(
      asRole(db, "authenticated", A, (tx) =>
        tx.query("update public.clients set photo_path = $1 where id = $2", [`${B}/otro/foto.webp`, CLIENT_A]),
      ),
    );
    expect(foreign).toBe(SQLSTATE.checkViolation);
  });
});
