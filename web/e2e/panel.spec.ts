import { readFileSync } from "node:fs";

import { expect, type Page, test } from "@playwright/test";

import { E2E_STATE_FILE, type E2EUser } from "./supabase-admin";

// PNG real de 1x1: el navegador lo comprime a WEBP y el servidor valida los bytes.
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

function trackBrowserErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("dialog", (dialog) => dialog.accept());
  return errors;
}

async function expectToast(page: Page, text: string | RegExp) {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
}

test("recorrido completo del panel en el celular", async ({ page }) => {
  const user = JSON.parse(readFileSync(E2E_STATE_FILE, "utf8")) as E2EUser;
  const errors = trackBrowserErrors(page);
  const unique = Date.now().toString(36);

  await test.step("sin sesión, /app manda al login", async () => {
    await page.goto("/app/clientes");
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fclientes/);
  });

  await test.step("login", async () => {
    await page.getByLabel("Correo").fill(user.email);
    await page.getByLabel("Contraseña").fill(user.password);
    await page.getByRole("button", { name: "Ingresar" }).click();
    await expect(page).toHaveURL(/\/app\/clientes$/);
  });

  await test.step("inicio muestra los pasos pendientes", async () => {
    await page.getByRole("link", { name: "Inicio" }).click();
    await expect(page.getByText("Te faltan 4 pasos")).toBeVisible();
  });

  await test.step("servicios: precio escrito a la chilena (12.000)", async () => {
    await page.goto("/app/servicios");
    await page.getByLabel("Nombre").first().fill("Corte E2E");
    await page.getByLabel("Precio (CLP)").first().fill("12.000");
    await page.getByLabel("Duración (min)").first().fill("30");
    await page.getByRole("button", { name: "Crear servicio" }).click();
    await expectToast(page, "Servicio creado.");
    await expect(page.getByText("Corte E2E").first()).toBeVisible();
    await expect(page.getByText(/\$12\.000\s·\s30 min/)).toBeVisible();
  });

  await test.step("horarios: abrir el lunes y copiar a martes-viernes", async () => {
    await page.goto("/app/horarios");
    await page.getByRole("switch", { name: "Lunes abierto" }).click();
    await page.getByRole("button", { name: "Copiar a martes–viernes" }).click();
    await page.getByRole("button", { name: "Guardar horario" }).click();
    await expectToast(page, "Horario guardado.");
    await page.reload();
    await expect(page.getByRole("switch", { name: "Viernes abierto" })).toBeChecked();
  });

  await test.step("negocio: link y WhatsApp normalizado", async () => {
    await page.goto("/app/negocio");
    await page.getByLabel("Tu link").fill(`e2e-${unique}`);
    await page.getByLabel("WhatsApp").fill("9 8765 4321");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expectToast(page, "Datos del negocio guardados.");
    await page.reload();
    await expect(page.getByLabel("WhatsApp")).toHaveValue("+56987654321");
  });

  await test.step("bloqueos: crear y eliminar", async () => {
    await page.goto("/app/bloqueos");
    await page.getByLabel("Motivo (opcional)").fill("Trámite E2E");
    await page.getByRole("button", { name: "Agregar bloqueo" }).click();
    await expectToast(page, "Bloqueo agregado.");
    await expect(page.getByText("Trámite E2E")).toBeVisible();
    await page.getByRole("button", { name: "Eliminar bloqueo" }).first().click();
    await expectToast(page, "Bloqueo eliminado.");
    await expect(page.getByText("Trámite E2E")).toHaveCount(0);
  });

  await test.step("inicio: los 4 pasos quedan listos", async () => {
    await page.goto("/app");
    await expect(page.getByText("Todo listo")).toBeVisible();
  });

  let clientUrl = "";
  await test.step("clientes: crear", async () => {
    await page.goto("/app/clientes/nuevo");
    await page.getByLabel("Nombre").fill("Matías E2E");
    await page.getByLabel("Teléfono (WhatsApp)").fill("9 1111 2222");
    await page.getByRole("button", { name: "Crear cliente" }).click();
    await expect(page).toHaveURL(/\/app\/clientes\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: "Matías E2E" })).toBeVisible();
    clientUrl = page.url();
  });

  await test.step("clientes: teléfono duplicado escrito distinto ofrece abrir la ficha", async () => {
    await page.goto("/app/clientes/nuevo");
    await page.getByLabel("Nombre").fill("Otro E2E");
    await page.getByLabel("Teléfono (WhatsApp)").fill("+56 9 1111 2222");
    await page.getByRole("button", { name: "Crear cliente" }).click();
    await page.getByRole("link", { name: "Abrir su ficha" }).click();
    await expect(page).toHaveURL(clientUrl);
  });

  await test.step("clientes: subir foto", async () => {
    await page.locator('input[type="file"]').setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG_1X1 });
    await expectToast(page, "Foto actualizada.");
    await expect(page.getByRole("img", { name: "Matías E2E" })).toBeVisible();
  });

  await test.step("clientes: rechaza un archivo que no es imagen", async () => {
    await page.locator('input[type="file"]').setInputFiles({
      name: "virus.png",
      mimeType: "image/png",
      buffer: Buffer.from("MZ esto no es una imagen"),
    });
    await expectToast(page, /No se pudo leer esa imagen|no es una imagen/);
  });

  await test.step("clientes: favorito y búsqueda", async () => {
    await page.getByRole("switch", { name: "Favorito" }).click();
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expectToast(page, "Cliente actualizado.");
    // Esperar a que llegue la página revalidada: navegar antes corta ese envío.
    await page.waitForLoadState("networkidle");
    await page.goto("/app/clientes?q=mat%C3%ADas");
    await expect(page.getByRole("link", { name: /Matías E2E/ })).toBeVisible();
    await expect(page.getByLabel("Favorito")).toBeVisible();
  });

  await test.step("logout", async () => {
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  expect(errors, "errores de JavaScript en el navegador").toEqual([]);
});
