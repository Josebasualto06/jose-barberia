import { describe, expect, it } from "vitest";

import { safeNextPath } from "@/lib/safe-redirect";

describe("safeNextPath", () => {
  it.each(["/app", "/app/agenda?semana=2026-10-05", "/app/clientes#favoritos"])(
    "acepta rutas internas: %s",
    (path) => {
      expect(safeNextPath(path)).toBe(path);
    },
  );

  it.each([
    null,
    "",
    "app",
    "https://sitio-falso.com",
    "//sitio-falso.com",
    "/\\sitio-falso.com",
    "\\\\sitio-falso.com",
    "/app\n/x",
    "javascript:alert(1)",
  ])("rechaza destinos externos o malformados: %s", (path) => {
    expect(safeNextPath(path)).toBe("/app");
  });

  it("normaliza segmentos relativos sin salir del origen", () => {
    expect(safeNextPath("/app/../login")).toBe("/login");
  });
});
