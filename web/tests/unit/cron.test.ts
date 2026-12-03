import { describe, expect, it } from "vitest";

import { isAuthorizedCron } from "../../src/lib/cron";

describe("isAuthorizedCron", () => {
  const SECRET = "s3cr3t-de-prueba-0123456789";

  it("acepta exactamente 'Bearer <CRON_SECRET>'", () => {
    expect(isAuthorizedCron(`Bearer ${SECRET}`, SECRET)).toBe(true);
  });

  it.each([null, "", SECRET, `Bearer ${SECRET}x`, `bearer ${SECRET}`, "Bearer "])("rechaza %s", (header) => {
    expect(isAuthorizedCron(header, SECRET)).toBe(false);
  });

  it("sin CRON_SECRET configurado rechaza todo (incluso 'Bearer ' vacío)", () => {
    expect(isAuthorizedCron("Bearer ", "")).toBe(false);
    expect(isAuthorizedCron("Bearer undefined", undefined)).toBe(false);
  });
});
