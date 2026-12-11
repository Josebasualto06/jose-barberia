import { readFileSync } from "node:fs";

import { devices, expect, type Page, test } from "@playwright/test";

import { addDaysToDate, utcToZonedParts, zonedToUtc } from "../src/lib/time";

import { adminClient, E2E_STATE_FILE, type E2EUser } from "./supabase-admin";

const TZ = "America/Santiago";

/** Próximo lunes en hora de Chile (nunca hoy, para no chocar con horas ya pasadas). */
function nextMondaySantiago(): string {
  const today = utcToZonedParts(new Date(), TZ).date;
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  return addDaysToDate(today, ((8 - weekday) % 7) || 7);
}

/** Simula a otra persona tomando una hora (inserción directa con service_role). */
async function takeSlotAsSomeoneElse(barberId: string, date: string, time: string) {
  const admin = adminClient();
  const service = await admin.from("services").select("id").eq("barber_id", barberId).eq("name", "Corte E2E").single();
  const client = await admin
    .from("clients")
    .insert({ barber_id: barberId, full_name: "Cliente rival", phone_e164: "+56955556666" })
    .select("id")
    .single();
  if (service.error || client.error) throw new Error("No se pudo preparar la cita rival");
  const startsAt = zonedToUtc(date, time, TZ).toISOString();
  const { error } = await admin.from("appointments").insert({
    barber_id: barberId,
    client_id: client.data.id,
    service_id: service.data.id,
    starts_at: startsAt,
    ends_at: startsAt,
    status: "confirmada",
  });
  if (error) throw new Error(`No se pudo insertar la cita rival: ${error.message}`);
}

/** Simula corridas promovidas de data-science/ (lo que escribe store.py con service_role). Devuelve la cita puntuada. */
async function fakePromotedModels(barberId: string): Promise<string> {
  const admin = adminClient();
  const appointment = await admin
    .from("appointments")
    .select("id, clients!inner(full_name)")
    .eq("barber_id", barberId)
    .eq("clients.full_name", "Cliente rival")
    .single();
  const runs = await admin
    .from("ml_runs")
    .insert([
      { barber_id: barberId, model_name: "noshow", version: "e2e", n_samples: 500, promoted: true, metrics: { base_rate: 0.07, skill: 0.05, reasons: [] } },
      { barber_id: barberId, model_name: "demand", version: "e2e", n_samples: 900, promoted: true, metrics: { improvement: 0.2, reasons: [] } },
    ])
    .select("id, model_name");
  if (appointment.error || runs.error) throw new Error("No se pudieron preparar las corridas ML");
  const runId = (model: string) => runs.data.find((run) => run.model_name === model)!.id;
  const tomorrow = addDaysToDate(utcToZonedParts(new Date(), TZ).date, 1);
  const scores = await admin
    .from("ml_noshow_scores")
    .insert({ run_id: runId("noshow"), barber_id: barberId, appointment_id: appointment.data.id, probability: 0.3 });
  const forecast = await admin.from("ml_demand_forecast").insert(
    [
      { hour: 17, predicted_bookings: 1.5 },
      { hour: 18, predicted_bookings: 3.5 },
    ].map((row) => ({ run_id: runId("demand"), barber_id: barberId, date: tomorrow, lower: 0, upper: 6, ...row })),
  );
  if (scores.error || forecast.error) throw new Error("No se pudieron guardar las predicciones de prueba");
  return appointment.data.id;
}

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

/** Formulario público de reserva, hasta que Turnstile entrega su token (claves de prueba). */
async function fillBooking(page: Page, name: string, phone: string, promotions = false) {
  await page.getByLabel("Nombre y apellido").fill(name);
  await page.getByLabel("Celular", { exact: true }).fill(phone);
  await page.getByLabel(/Acepto el aviso de privacidad/).check();
  if (promotions) await page.getByLabel(/Quiero recibir promociones/).check();
  await expect(page.locator('input[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 20_000 });
}

test("recorrido completo del panel en el celular", async ({ page, browser }, testInfo) => {
  // Un solo recorrido largo (cada paso depende del anterior): el límite general de 60 s no alcanza.
  test.setTimeout(120_000);
  const user = JSON.parse(readFileSync(E2E_STATE_FILE, "utf8")) as E2EUser;
  const errors = trackBrowserErrors(page);
  const unique = Date.now().toString(36);

  await test.step("sin sesión, /app manda al login", async () => {
    await page.goto("/app/clientes");
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fclientes/);
  });

  await test.step("modo día: se activa al instante y se recuerda al recargar", async () => {
    const html = page.locator("html");
    await expect(html).toHaveClass(/\bdark\b/);
    await page.getByRole("button", { name: "Cambiar a modo día" }).click();
    await expect(html).not.toHaveClass(/\bdark\b/);
    await page.reload();
    await expect(html).not.toHaveClass(/\bdark\b/);
    await page.getByRole("button", { name: "Cambiar a modo oscuro" }).click();
    await expect(html).toHaveClass(/\bdark\b/);
  });

  await test.step("login", async () => {
    await page.getByLabel("Correo").fill(user.email);
    await page.getByLabel("Contraseña").fill(user.password);
    await page.getByRole("button", { name: "Ingresar" }).click();
    await expect(page).toHaveURL(/\/app\/clientes$/);
  });

  await test.step("inicio muestra los pasos pendientes", async () => {
    await page.getByRole("link", { name: "Hoy" }).click();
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

  await test.step("hoy: con todo configurado, la lista de pasos desaparece", async () => {
    await page.goto("/app");
    await expect(page.getByText("Citas de hoy")).toBeVisible();
    await expect(page.getByText("Configura tu barbería")).toHaveCount(0);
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

  const monday = nextMondaySantiago();
  await test.step("agenda: agendar desde la ficha del cliente (precio congelado)", async () => {
    await page.goto(clientUrl);
    await page.getByRole("link", { name: "Agendar cita" }).click();
    await expect(page.getByText("Matías E2E")).toBeVisible();
    await page.getByLabel("Servicio").selectOption({ label: "Corte E2E · $12.000 · 30 min" });
    await page.getByLabel("Fecha").fill(monday);
    await page.getByRole("option", { name: "10:00" }).click();
    await page.getByRole("button", { name: "Agendar cita" }).click();
    await expect(page).toHaveURL(new RegExp(`/app/agenda\\?fecha=${monday}$`));
    await expect(page.getByRole("link", { name: /10:00.*Matías E2E.*Corte E2E.*\$12\.000/ })).toBeVisible();
  });

  await test.step("agenda: la grilla ya no ofrece lo ocupado (cita 10:00-10:30)", async () => {
    await page.goto(`/app/agenda/nueva?fecha=${monday}`);
    await page.getByLabel("Servicio").selectOption({ label: "Corte E2E · $12.000 · 30 min" });
    await expect(page.getByRole("option", { name: "10:30" })).toBeVisible();
    await expect(page.getByRole("option", { name: "10:00" })).toHaveCount(0);
    await expect(page.getByRole("option", { name: "10:15" })).toHaveCount(0);
  });

  await test.step("agenda: si otra persona toma la hora antes de confirmar -> 'ya fue tomada'", async () => {
    await page.getByRole("button", { name: /Cliente nuevo/ }).click();
    await page.getByLabel("Nombre").fill("Rival E2E");
    await page.getByLabel("Teléfono (WhatsApp)").fill("9 3333 4444");
    await page.getByRole("option", { name: "10:30" }).click();
    await takeSlotAsSomeoneElse(user.id, monday, "10:30");
    await page.getByRole("button", { name: "Agendar cita" }).click();
    await expectToast(page, "Esa hora ya fue tomada. Elige otra.");
    await expect(page.getByRole("option", { name: "10:30" })).toHaveCount(0);
  });

  await test.step("agenda: reagendar y completar", async () => {
    await page.goto(`/app/agenda?fecha=${monday}`);
    await page.getByRole("link", { name: /10:00.*Matías E2E/ }).click();
    await page.getByRole("option", { name: "11:00" }).click();
    await page.getByRole("button", { name: "Mover cita" }).click();
    await expectToast(page, /Cita movida a/);
    await page.getByRole("button", { name: "Completar" }).click();
    await expectToast(page, "Cita completada.");
    await expect(page.getByText("Completada", { exact: true })).toBeVisible();
  });

  await test.step("bloqueos: crear uno que choca con una cita avisa cuál", async () => {
    await page.goto("/app/bloqueos");
    await page.getByLabel("Desde").fill(monday);
    await page.getByLabel("Hasta").fill(monday);
    await page.getByLabel("Motivo (opcional)").fill("Trámite con cita");
    await page.getByRole("button", { name: "Agregar bloqueo" }).click();
    await expectToast(page, /hay 1 cita dentro: Cliente rival/);
  });

  // Clientes del barbero: otro contexto, sin la sesión del panel.
  const visitors = await browser.newContext({ ...devices["iPhone 13"], baseURL: testInfo.project.use.baseURL });
  const visitor = await visitors.newPage();
  errors.push(...trackBrowserErrors(visitor));
  const bookingUrl = `/reservar/e2e-${unique}`;
  const tuesday = addDaysToDate(monday, 1);
  let appointmentPath = "";

  await test.step("reserva pública: un link inexistente da 404 en español", async () => {
    const response = await visitor.goto("/reservar/no-existe-e2e");
    expect(response?.status()).toBe(404);
    await expect(visitor.getByText("Página no encontrada")).toBeVisible();
  });

  await test.step("reserva pública: portada y, con un solo servicio, 'Reservar hora' lleva directo al día", async () => {
    await visitor.goto(bookingUrl);
    await expect(visitor.getByRole("heading", { name: "Barbería E2E" })).toBeVisible();
    await visitor.getByRole("link", { name: "Reservar hora" }).click();
    await expect(visitor.getByRole("heading", { name: /Reservar hora/ })).toBeVisible();
    await visitor.locator(`a[href*="fecha=${tuesday}"]`).click();
    await visitor.getByRole("link", { name: "10:00", exact: true }).click();
    await expect(visitor.getByRole("heading", { name: /Tus datos/ })).toBeVisible();
  });

  await test.step("reserva pública: dos personas piden la misma hora -> la segunda ve que se ocupó", async () => {
    const rival = await visitors.newPage();
    const rivalErrors = trackBrowserErrors(rival);
    await rival.goto(visitor.url());
    await fillBooking(visitor, "Cliente Web E2E", "9 4444 5555", true);
    await fillBooking(rival, "Rival Web E2E", "9 6666 7777");
    await visitor.getByRole("button", { name: /^Confirmar · / }).click();
    await expect(visitor).toHaveURL(/\/cita\/[0-9a-f-]{36}\?nueva=1$/);
    await rival.getByRole("button", { name: /^Confirmar · / }).click();
    await expect(rival.getByText(/se acaba de ocupar|ya no está disponible/).first()).toBeVisible();
    errors.push(...rivalErrors);
    await rival.close();
  });

  await test.step("reserva pública: el link de la cita ofrece WhatsApp y calendario", async () => {
    await expect(visitor.getByText(/Tu hora quedó reservada/)).toBeVisible();
    await expect(visitor.getByText("Pendiente de confirmación")).toBeVisible();
    await expect(visitor.getByRole("link", { name: /Avisar a Barbería E2E por WhatsApp/ })).toHaveAttribute(
      "href",
      /^https:\/\/wa\.me\/56987654321\?text=/,
    );
    appointmentPath = new URL(visitor.url()).pathname;
    const ics = await visitor.request.get(`${appointmentPath}/calendario`);
    expect(ics.headers()["content-type"]).toContain("text/calendar");
    expect(await ics.text()).toContain("SUMMARY:Corte E2E en Barbería E2E");
  });

  await test.step("reserva pública: dejar de recibir promociones en un clic y aviso de privacidad a mano", async () => {
    await expect(visitor.getByRole("link", { name: "Aviso de privacidad" })).toBeVisible();
    await visitor.getByRole("button", { name: "No quiero recibir promociones de Barbería E2E" }).click();
    await expect(visitor.getByText("Listo: ya no recibirás promociones.")).toBeVisible();
    await visitor.reload();
    await expect(visitor.getByRole("button", { name: /No quiero recibir promociones/ })).toHaveCount(0);
  });

  await test.step("panel: la reserva web aparece en Hoy por confirmar", async () => {
    await page.goto("/app");
    await expect(page.getByText("Por confirmar (1)")).toBeVisible();
    await expect(page.getByRole("link", { name: /10:00.*Cliente Web E2E.*Corte E2E.*web/ })).toBeVisible();
  });

  await test.step("reserva pública: el cliente cambia su hora desde su link", async () => {
    await visitor.goto(appointmentPath);
    await visitor.getByRole("link", { name: "Cambiar hora" }).click();
    await expect(visitor.getByRole("heading", { name: "Cambiar mi hora" })).toBeVisible();
    await visitor.locator(`a[href*="fecha=${tuesday}"]`).first().click();
    await visitor.getByRole("link", { name: "11:00", exact: true }).click();
    await visitor.getByRole("button", { name: "Cambiar a esta hora" }).click();
    await expect(visitor).toHaveURL(/\/cita\/[0-9a-f-]{36}\?cambiada=1$/);
    await expect(visitor.getByText(/Listo, cambiaste tu hora/)).toBeVisible();
    await page.goto("/app");
    await expect(page.getByRole("link", { name: /11:00.*Cliente Web E2E.*Corte E2E.*web/ })).toBeVisible();
  });

  await test.step("lista de espera: un cliente se anota y el barbero lo ve con las horas libres", async () => {
    await visitor.goto(`${bookingUrl}/espera?fecha=${tuesday}`);
    await visitor.getByLabel("Nombre y apellido").fill("Espera E2E");
    await visitor.getByLabel(/^Celular/).fill("9 5555 6666");
    await visitor.getByLabel(/Acepto el aviso de privacidad/).check();
    await expect(visitor.locator('input[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 20_000 });
    await visitor.getByRole("button", { name: "Anotarme en la lista de espera" }).click();
    await expect(visitor.getByText(/quedaste en la lista de espera/)).toBeVisible();

    await page.goto("/app");
    await expect(page.getByText("Lista de espera: se liberó una hora")).toBeVisible();
    await expect(page.getByRole("link", { name: "Avisar" })).toHaveAttribute("href", /^https:\/\/wa\.me\/56955556666\?text=.*Se%20liber%C3%B3%20una%20hora/);
    await page.goto("/app/espera");
    await expect(page.getByRole("heading", { name: "Lista de espera" })).toBeVisible();
    await page.getByRole("button", { name: "Quitar" }).click();
    await expectToast(page, "Quitado de la lista de espera.");
    await expect(page.getByText("Nadie en la lista de espera")).toBeVisible();
  });

  await test.step("reserva pública: el cliente cancela desde su link y la hora vuelve a quedar libre", async () => {
    await visitor.goto(appointmentPath);
    await visitor.getByRole("button", { name: "Cancelar mi hora" }).click();
    await visitor.getByRole("button", { name: "Sí, cancelar" }).click();
    await expect(visitor.getByText("Cancelada", { exact: true })).toBeVisible();
    await visitor.goto(bookingUrl);
    await visitor.getByRole("link", { name: "Reservar hora" }).click();
    await visitor.locator(`a[href*="fecha=${tuesday}"]`).click();
    await expect(visitor.getByRole("link", { name: "10:00", exact: true })).toBeVisible();
    await page.goto("/app");
    await expect(page.getByText(/^Por confirmar/)).toHaveCount(0);
  });
  await visitors.close();

  await test.step("estadísticas: los tres períodos cargan con gráficos y tablas", async () => {
    for (const periodo of ["30", "90", "365"]) {
      await page.goto(`/app/estadisticas?periodo=${periodo}`);
      await expect(page.getByText("Ingresos del período")).toBeVisible();
      await expect(page.getByRole("img", { name: "Gráfico de ingresos del período" })).toBeVisible();
      await expect(page.getByRole("table", { name: /Porcentaje de minutos ocupados/ })).toBeVisible();
    }
    await page.getByText("Ver datos").first().click();
    await expect(page.getByRole("table", { name: "Ingresos" })).toBeVisible();
  });

  await test.step("estadísticas: fijar la meta del mes muestra el avance", async () => {
    await page.getByLabel("Meta de ingresos del mes").fill("1.500.000");
    await page.getByRole("button", { name: "Guardar" }).click();
    await expectToast(page, "Meta guardada.");
    await expect(page.getByText("Meta del mes: $1.500.000")).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Avance de la meta" })).toBeVisible();
  });

  await test.step("estadísticas: descargar el PDF del mes y el Excel; sin sesión no se puede", async () => {
    await page.goto("/app/estadisticas");
    const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "PDF del mes" }).click()]);
    expect(pdf.suggestedFilename()).toMatch(/^jb-reporte-\d{4}-\d{2}\.pdf$/);
    expect(readFileSync(await pdf.path()).subarray(0, 5).toString()).toBe("%PDF-");
    const [excel] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Excel del mes" }).click()]);
    expect(excel.suggestedFilename()).toMatch(/^jb-reporte-\d{4}-\d{2}\.xlsx$/);
    expect(readFileSync(await excel.path()).subarray(0, 2).toString()).toBe("PK");
    const [all] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Excel con todo el historial" }).click()]);
    expect(all.suggestedFilename()).toMatch(/^jb-reporte-completo-\d{4}-\d{2}-\d{2}\.xlsx$/);

    expect((await page.request.get("/app/reportes/pdf?mes=2099-01")).status()).toBe(400);
    const anonymous = await browser.newContext();
    const response = await anonymous.request.get("/app/reportes/excel?mes=todo", { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toContain("/login");
    await anonymous.close();
  });

  await test.step("estadísticas: encender predicciones sin modelo entrenado no muestra nada, y el aviso público lo menciona", async () => {
    const privacyUrl = `/reservar/e2e-${unique}/privacidad`;
    const mlLine = page.getByText(/Estimar la demanda de horas/);
    await page.getByRole("switch", { name: "Activar predicciones" }).click();
    await expectToast(page, "Predicciones activadas.");
    await expect(page.getByText(/Aún no se ha entrenado/).first()).toBeVisible();
    await expect(page.getByRole("table", { name: /Citas esperadas/ })).toHaveCount(0);
    await page.goto(privacyUrl);
    await expect(mlLine).toBeVisible();

    // Con modelos promovidos: pronóstico en Estadísticas y riesgo en la cita.
    const scoredAppointment = await fakePromotedModels(user.id);
    await page.goto("/app/estadisticas");
    await expect(page.getByText(/^Activo \(entrenado el/)).toHaveCount(2);
    const forecast = page.getByRole("table", { name: /Citas esperadas/ });
    await expect(forecast.getByRole("row")).toHaveCount(2); // encabezado + mañana
    await expect(forecast.getByRole("row").nth(1)).toContainText(/≈ 5 \(\d+–\d+\).*18:00/);
    await page.goto(`/app/agenda/${scoredAppointment}`);
    await expect(page.getByText(/Riesgo de que no llegue: 30% \(tus citas: 7%\)\. Más alto que lo normal/)).toBeVisible();

    await page.goto("/app/estadisticas");
    await expect(page.getByRole("switch", { name: "Activar predicciones" })).toBeChecked();
    await page.getByRole("switch", { name: "Activar predicciones" }).click();
    await expectToast(page, "Predicciones desactivadas.");
    await expect(forecast).toHaveCount(0);
    await page.goto(`/app/agenda/${scoredAppointment}`);
    await expect(page.getByText(/Riesgo de que no llegue/)).toHaveCount(0);
    await page.goto(privacyUrl);
    await expect(mlLine).toHaveCount(0);
  });

  await test.step("privacidad: el correo y el plazo aparecen en el aviso público", async () => {
    await page.goto("/app/privacidad");
    await page.getByLabel("Correo para solicitudes de privacidad").fill("privacidad.e2e@example.test");
    await page.getByLabel("Plazo de conservación").selectOption("5");
    await page.getByRole("button", { name: "Guardar" }).click();
    await expectToast(page, "Privacidad guardada.");
    await page.goto(`/reservar/e2e-${unique}/privacidad`);
    await expect(page.getByText(/al correo privacidad\.e2e@example\.test/).first()).toBeVisible();
    await expect(page.getByText(/Si pasan 5 años/)).toBeVisible();
  });

  await test.step("privacidad: exportar los datos de un cliente (acceso y portabilidad)", async () => {
    const response = await page.request.get(`${new URL(clientUrl).pathname}/exportar`);
    expect(response.headers()["content-disposition"]).toContain("datos-matias-e2e-");
    expect((await response.json()).datos_personales).toMatchObject({ nombre: "Matías E2E", telefono: "+56911112222" });
  });

  await test.step("privacidad: registrar una solicitud desde la ficha y resolverla", async () => {
    await page.goto(clientUrl);
    await page.getByText("Registrar una solicitud de este cliente").click();
    await page.getByLabel("Qué pidió").selectOption("supresion");
    await page.getByRole("button", { name: "Registrar solicitud" }).click();
    await expectToast(page, "Solicitud registrada.");
    await page.goto("/app/privacidad");
    await expect(page.getByText(/1 pendiente/)).toBeVisible();
    await page.getByLabel("Respuesta").fill("Datos anonimizados");
    await page.getByRole("button", { name: "Resuelta" }).click();
    await expectToast(page, "Solicitud resuelta.");
  });

  await test.step("privacidad: bloquear y anonimizar (las citas se conservan)", async () => {
    await page.goto(clientUrl);
    await page.getByRole("button", { name: "Bloquear" }).click();
    await expectToast(page, /Cliente bloqueado/);
    await expect(page.getByText(/Bloqueado desde/)).toBeVisible();
    await page.getByRole("button", { name: "Anonimizar" }).click();
    await expectToast(page, "Cliente anonimizado.");
    await expect(page.getByRole("heading", { name: "Cliente anonimizado" })).toBeVisible();
    await expect(page.getByText("Corte E2E").first()).toBeVisible();
    await page.goto("/app/clientes?q=mat%C3%ADas");
    await expect(page.getByRole("link", { name: /Matías E2E/ })).toHaveCount(0);
  });

  await test.step("logout", async () => {
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  expect(errors, "errores de JavaScript en el navegador").toEqual([]);
});
