import { afterEach, describe, expect, it, vi } from "vitest";

import { onRequestError, register } from "../../src/instrumentation";

const request = { path: "/cita/0b6a6f1e-1234-4abc-8def-0123456789ab?cambiada=1", method: "GET", headers: {} };
const context = {
  routerKind: "App Router",
  routePath: "/cita/[token]",
  routeType: "render",
  renderSource: "react-server-components",
  revalidateReason: undefined,
} as const;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("onRequestError", () => {
  it("una línea con la ruta sin el token ni la query", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await onRequestError(Object.assign(new Error("boom"), { digest: "123" }), request, context);
    expect(log).toHaveBeenCalledWith("[error] GET /cita/:id ruta=/cita/[token] tipo=render digest=123 boom");
  });

  it("ignora la conexión cortada por el navegador", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await onRequestError(new Error("The destination stream closed early."), request, context);
    expect(log).not.toHaveBeenCalled();
  });
});

describe("register", () => {
  it("en producción avisa qué variable falta y qué queda sin funcionar", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("CRON_SECRET", "");
    register();
    expect(warn).toHaveBeenCalledWith(
      "[config] Falta CRON_SECRET. Queda sin funcionar: las tareas programadas (borrado diario y plazo de conservación).",
    );
  });
});
