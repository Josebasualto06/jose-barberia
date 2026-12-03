import { existsSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PORT = 3123;
// Edge del sistema; si no está instalado, E2E_CHROMIUM=<ruta a chrome.exe> usa un Chromium local.
const CHROMIUM = process.env.E2E_CHROMIUM;
const browser = CHROMIUM ? { launchOptions: { executablePath: CHROMIUM } } : { channel: "msedge" };

/**
 * Pruebas end-to-end en un navegador real (Edge del sistema, sin descargas)
 * contra el build de producción y el Supabase de .env.local, con una cuenta
 * temporal que se crea y se borra (e2e/global-setup.ts).
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...browser,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "celular",
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium", ...browser },
    },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: Boolean(process.env.E2E_REUSE_SERVER),
    timeout: 60_000,
    // Claves de prueba oficiales de Cloudflare: el widget aprueba solo, sin resolver desafíos.
    env: { TURNSTILE_SITE_KEY: "1x00000000000000000000AA", TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA" },
  },
});
