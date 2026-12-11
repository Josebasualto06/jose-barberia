# Contexto para IA — JB Barbería

> Lee esto antes de tocar código. Estado al 2026-12-07. Si algo aquí contradice
> al código o a `git log`, manda el código; actualiza este archivo.

## Qué es

App web para **barberos independientes: 1 cuenta = 1 barbero** (sin barberías con empleados ni roles).
Agenda citas, gestiona clientes, recibe reservas online desde un link público y ve estadísticas/ML
de **su propio** negocio. Hoy la usa solo José (Chile) y los registros están cerrados; abrirlos a otros
barberos es una fase futura (ver tabla). Por eso **nada puede suponer un único barbero**: todo se
resuelve por `barber_id` / slug. Reemplazó a una app Flask local, retirada el 2026-10-08
(queda en el historial de git; sus datos eran de prueba).

Interlocutor: José. Responder **en español**, explicando cada paso y el porqué (estilo CTO).

## Alcance prioritario

Esta app queda **solo para barberos individuales** (1 cuenta = 1 barbero). La Fase 11
(registro masivo, cobro, dueños con varios barberos) **no se hace aquí**; si se escala
después, será otro producto usando este como prototipo. No mezclar requisitos de
barbería con empleados en este repo.

Orden acordado con José (2026-11-26):
1. **Fase 8** (prioridad): recordatorios WhatsApp y pedir reseña.
2. **Fase 10**: producción (Vercel + Supabase Pro + SMTP + Turnstile real).
3. **Fase 5c**: el cliente cambia hora desde su link + lista de espera.
4. **Fase 9**: andamiaje ML ahora (tablas ya existen), con interruptor on/off;
   no mostrar predicciones hasta que un modelo supere el baseline con datos reales.
5. **Fase 7b** al final: Excel y PDF mensual.

La Fase 5b (privacidad) quedó **aprobada** el 2026-11-26. Las fases 8, 10 (código), 5c, 9 y 7b se
implementaron el 2026-12-03 en ese orden (un commit por fase) y esperan la revisión de José.
La identidad visual negro/dorado de JB.Barber (2026-12-05; solo diseño, sin elegir barbero, cuentas de
cliente, categorías de servicios ni dirección, que no existen en la app), con modo día y "Casablanca" en el
logo, quedó **aprobada** por José el 2026-12-07 y se subió a producción ese día.
**Los pasos de José de la Fase 10 (claves y variables en Vercel, CRON_SECRET, Resend, Turnstile real, planes
Pro, monitor) van al final** (José, 2026-12-07): quedan listados en el README y se activan cuando él lo pida.

## Estructura del repo

```
jose_barberia/                 ← repo git propio (NO el repo padre "New project/")
├── supabase/                  ← esquema = contrato compartido entre web/ y data-science/
│   ├── config.toml            ← config local endurecida (auth, storage 5 MiB)
│   ├── migrations/            ← SQL versionado (init → … → 20261203150000_ml_switch.sql)
│   └── templates/confirmation.html  ← email con token_hash
├── web/                       ← app Next.js (todo el código nuevo vive aquí)
│   ├── src/app/(auth)/        ← login, actions.ts (Server Actions)
│   ├── src/app/app/           ← área protegida (/app)
│   ├── src/app/auth/confirm/  ← route handler de confirmación de email
│   ├── src/lib/supabase/      ← server.ts | admin.ts | proxy.ts | database.types.ts
│   ├── src/lib/validation/    ← esquemas zod compartidos cliente/servidor
│   ├── src/app/api/           ← cron/daily, cron/retention (CRON_SECRET), health
│   ├── src/instrumentation.ts ← aviso de variables faltantes + una línea "[error]" por falla
│   ├── src/proxy.ts           ← Next 16: reemplaza a middleware.ts
│   ├── scripts/               ← db.mts (push/types), verify-rls.mts, seed-demo.mts, create-owner.mts
│   ├── e2e/                   ← Playwright: un recorrido largo en vista celular
│   └── tests/                 ← db/ (PGlite + shim Supabase), unit/
└── data-science/              ← Python (jb_ml): modelos de inasistencia y demanda (Fase 9)
```

## Stack y versiones (verificadas)

- Next.js **16.3** (App Router, Turbopack), React 19, TypeScript `strict`, Tailwind v4.
- shadcn/ui preset `base-nova` → componentes sobre **Base UI** (`@base-ui/react`), no Radix.
  `Button` no tiene `asChild`; para links usar `buttonVariants()` sobre `<Link>`.
- Supabase: `@supabase/supabase-js` 2.117, `@supabase/ssr` 0.12, CLI 2.118 (devDependency).
- zod **4** (`z.email()`, `z.flattenError()`), react-hook-form 7 + `@hookform/resolvers` 5.
- Vitest 5 + PGlite 0.5 para tests; Playwright para e2e. Node 24, npm 11. Recharts 3 (gráficos).
- Reportes: `write-excel-file` (xlsx; solo depende de fflate) y `pdf-lib` (fuentes estándar como datos JS,
  sin leer el disco: funciona en Vercel; solo cubren WinAnsi, ver `toWinAnsi()`).
- `data-science/`: Python 3.11+ (probado con 3.13) con pandas, numpy, scikit-learn, scipy, psycopg 3.
  Entorno en `data-science/.venv` (ignorado por git).

### Next.js 16 — diferencias que rompen código de tutoriales
- `middleware.ts` → **`src/proxy.ts`** con `export function proxy()`; runtime Node.js.
- `cookies()`, `headers()`, `params`, `searchParams` son **async** (`await`).
- Tipos globales `PageProps<"/ruta">` / `LayoutProps<...>`: requieren `next typegen`
  (el script `typecheck` ya lo corre).
- Docs de la versión instalada: `web/node_modules/next/dist/docs/`. Consultarlas antes de usar APIs de Next.

## Comandos (desde `web/`)

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo (localhost:3000) |
| `npm test` | ~320 tests: RLS/constraints/triggers en PGlite + unitarios (incl. cambio de hora de Chile). Sin Docker ni red |
| `npm run e2e` | Build + recorrido completo en navegador real (Edge, vista celular) con cuenta temporal contra Supabase; falla ante cualquier error de JS. Sin Edge: `npm run build` y `E2E_CHROMIUM="<chrome.exe>" npx playwright test` (en este PC: `$LOCALAPPDATA/ms-playwright/chromium-1228/chrome-win64/chrome.exe`) |
| `npm run typecheck` / `npm run lint` / `npm run build` | Validación; deben quedar en verde antes de commitear |
| `npm run db:push -- --dry-run` | Muestra migraciones pendientes contra Supabase Cloud |
| `npm run db:push` | Aplica migraciones (usa `SUPABASE_DB_URL`, redacta la contraseña) |
| `npm run db:types` | Regenera `database.types.ts` desde la BD real |
| `npm run db:verify -- --yes` | E2E contra Supabase real: 2 cuentas, acceso cruzado, anon, RPC de reserva pública cerrada, 10 reservas simultáneas (11 checks) |
| `npm run create-owner` | Crea la cuenta única del barbero (terminal interactiva) |
| `npm run seed-demo -- --yes` | Borra y recrea la cuenta DEMO (`demo@jb-barberia.example`) con ~700 citas ficticias realistas; imprime la contraseña. Nunca toca la cuenta real |
| `npm run seed-demo -- --yes --refresh` | Igual, pero conserva el usuario y la contraseña: solo reemplaza los datos (al día de hoy). Deja `ml_enabled` encendido |

También funcionan desde la raíz del repo (`package.json` raíz reenvía a `web/`).

Desde `data-science/` (ver su README): `.venv/Scripts/python -m pytest` (25 tests sintéticos),
`.venv/Scripts/python -m jb_ml --dry-run` (entrena y evalúa sin escribir) y `-m jb_ml` (guarda corridas).

## Base de datos — invariantes que NO se deben romper

- **Instantes en `timestamptz` (UTC)**; se convierten a la zona del barbero al mostrar.
  Zonas permitidas: `America/Santiago`, `America/Punta_Arenas`, `Pacific/Easter`.
- **Montos CLP en `integer`** (sin decimales).
- **`weekday`: 0 = domingo … 6 = sábado** (como `extract(dow)` y `Date.getDay()`).
  El Flask usaba 0 = lunes: convertir al migrar.
- **Toda tabla lleva `barber_id`** + `unique (id, barber_id)`; las tablas hijas usan
  **FKs compuestas `(x_id, barber_id)`**, porque las FKs no pasan por RLS.
- **Sin traslapes**: exclusion constraint en `appointments` (intervalo `[)`, solo estados
  `pendiente/confirmada/completada`) y en `business_hours`. Al crear una cita, insertar y
  **capturar el error `23P01`**; nunca confiar solo en una verificación previa.
- **`ends_at` y `cancelled_at` los fija el trigger** `appointments_before_write`
  (duración del servicio + `buffer_minutes`). Lo que envíe la app se ignora.
- Estados de cita: `pendiente | confirmada | completada | cancelada | no_show` (guion bajo).
- Teléfonos: `phone_e164` (`^\+[1-9][0-9]{7,14}$`), único por barbero. **Nulo solo si el cliente está anonimizado**
  (`anonymized_at`); usar `formatPhone()` (acepta null) y nunca armar un link de WhatsApp sin teléfono.
- Consentimientos separados: `privacy_accepted_at` (requisito para reservar) ≠
  `marketing_consent` + `marketing_consent_at` (opcional). Ley 19.628.
- Tablas `ml_*`: el barbero solo **lee**; escribe `service_role` (job de `data-science/`). En `ml_insights`
  solo puede cambiar `dismissed`. A lo más **una corrida promovida** por barbero y modelo
  (`ml_runs_one_promoted_idx`): el job baja la anterior antes de insertar la nueva.
- `reminder_log`: el barbero inserta y borra **solo envíos manuales** (`method = 'manual'`, estado
  `sent`/`skipped`); `sent` exige `sent_at`. Tipos: `24h`, `2h`, `review`. Cambiar la hora de una cita
  borra sus recordatorios 24h/2h (trigger `appointments_reset_reminders`) para que se vuelvan a ofrecer.
- `waitlist_entries`: una por cliente, servicio y día; se borran solas cuando pasa el día (cron diario)
  y al anonimizar al cliente.

### Seguridad / RLS
- RLS activo en **todas** las tablas (`(select auth.uid())` en las políticas).
- `anon` **sin ningún privilegio**. Lo público (reserva, link de cita) pasa por
  Server Actions/Route Handlers que validan slug o `public_token` y usan `admin.ts`.
- **Con `admin.ts` no hay RLS: toda consulta filtra `barber_id` explícito** (ver `src/lib/agenda.ts`).
  Las funciones `book_public_appointment`, `cancel_public_appointment`, `register_booking_attempt`,
  `reschedule_public_appointment`, `join_public_waitlist`, `purge_expired_data` y
  `clients_past_retention_all` solo las ejecuta `service_role` (revocadas a `anon` y `authenticated`).
- Rutas de cron (`/api/cron/*`): exigen `Authorization: Bearer $CRON_SECRET` (comparación en tiempo
  constante, `src/lib/cron.ts`); el `proxy` no las toca. `/api/health` no expone datos.
- Ojo: los default privileges de Supabase dan `EXECUTE` a `authenticated` en funciones nuevas;
  revocarlo explícitamente si la función no es para el barbero.
- Se revocó `EXECUTE` de todas las funciones de `public` (Supabase expone funciones como RPC).
  **Toda función nueva necesita `grant execute` explícito** si la usa `authenticated`.
- `TRUNCATE` revocado (RLS no lo cubre).
- **Tabla nueva ⇒** habilitar RLS + políticas + grants mínimos. El test
  "todas las tablas de public tienen RLS activo" falla si se olvida.

### Cambiar el esquema
1. Crear una **migración nueva** en `supabase/migrations/` (timestamp posterior). Nunca editar una ya aplicada.
2. Agregar tests en `web/tests/db/schema.test.ts`; correr `npm test`.
3. `npm run db:push`, luego `npm run db:types`.

## Reglas de código

- **`service_role` / `admin.ts` solo en servidor** (tiene `import "server-only"`). Nunca con prefijo `NEXT_PUBLIC_`.
- En el servidor verificar la sesión con **`getClaims()`**; **nunca `getSession()`** (no verifica el JWT).
- El `proxy` solo hace redirecciones de UX; la autorización real es RLS. Las páginas protegidas verifican igual.
- Server Actions: **revalidar siempre con zod** (son endpoints públicos), devolver `ActionResult`
  (`src/lib/validation/auth.ts`) y no revelar si un email existe.
- Redirecciones con `?next=`: pasar siempre por `safeNextPath()` (anti open-redirect).
- Prohibido `any` explícito (ESLint en error); si es inevitable, `eslint-disable` con motivo.
- Server Components + Server Actions; evitar estado global en cliente.
- UI y mensajes en español de Chile (`lang="es-CL"`); moneda `$12.000` (`formatCLP`).
- Panel (`/app/*`): toda página y Server Action empieza con `requireBarber()` / `getBarber()`
  (`src/lib/auth/require-barber.ts`). Acciones devuelven `ActionResult` (`src/lib/action-result.ts`);
  los formularios lo muestran con `handleActionResult()` (`src/lib/forms.ts`).
- Ante restricciones de la BD (unique, FK, exclusion): **intentar y reaccionar al código**
  (`23505`, `23503`, `23P01`), no "verificar y después escribir".
- Fechas/horas: conversión hora local ↔ UTC solo con `src/lib/time.ts` y la zona del barbero
  guardada en la BD (nunca la del navegador). Teléfonos: `normalizePhone()` (`src/lib/phone.ts`).
- Móvil primero: inputs nativos (`type="date|time"`, `NativeSelect`), alto `h-10`, barra inferior.
- Al enviar formularios con transformaciones zod, mandar al servidor los valores crudos (`getValues()`):
  el servidor valida y normaliza de nuevo.
- Fotos de clientes: bucket privado `client-photos`, ruta `<barber_id>/<client_id>/<uuid>.<ext>`;
  validar tipo real con `detectImageType()` (bytes) y mostrar con `signedPhotoUrls()` (1 h).
  Nunca URLs públicas ni `next/image` optimizado para fotos privadas (`unoptimized`).
- Búsquedas en `.or()` de PostgREST: siempre pasar el texto por `sanitizeSearch()`.
- Navegación del panel: Hoy, Agenda, Clientes, Números (Estadísticas), Ajustes (hub). Lista de espera bajo Agenda; Privacidad bajo Ajustes.
- **Horas libres: siempre `computeFreeSlots()` (`src/lib/availability.ts`)**, vía `freeSlotsFor()` (`src/lib/agenda.ts`).
  Para la reserva pública usar `publicBooking: true` (anticipación mínima/máxima, solo servicios activos). La BD (`23P01`) es el árbitro final.
- **Reserva pública** (`/reservar/[slug]`, `/cita/[token]`, `src/lib/public-booking.ts`), en este orden:
  zod → Turnstile → `register_booking_attempt` (10/h por IP+barbero, IP como HMAC, filas de 24 h) →
  la hora debe estar en `freeSlotsFor(publicBooking)` (horario y bloqueos no los ve la exclusion) →
  RPC `book_public_appointment` (cliente + cita en una transacción). **Un cliente existente nunca se
  modifica desde el formulario público**; si el nombre no coincide queda en las notas de la cita.
  Turnstile: `TURNSTILE_SITE_KEY`/`TURNSTILE_SECRET_KEY` (sin `NEXT_PUBLIC_`: el server pasa la site key
  como prop). Vacías en dev = claves de prueba de Cloudflare; vacías en producción = reserva desactivada.
  `/cita/[token]`: el token es la credencial (noindex, `no-referrer`); cancela en la BD respetando
  `cancellation_notice_hours`. La **portada** (sello, ciudad, servicios, ubicación y WhatsApp) se muestra siempre;
  el servicio se elige solo con `?servicio=` (sin autoselección): con un solo servicio, "Reservar hora" lleva
  directo a elegir el día. Todo link que abra un día concreto debe llevar `servicio` y `fecha`.
- Citas: el precio se congela al crear (trigger). Para ingresos/contadores usar solo estados activos
  (`pendiente/confirmada/completada`); canceladas y `no_show` no suman. Mismo criterio en todas las pantallas.
- Formularios con estado: envolver en `<FormFieldset>` (`src/components/form-fieldset.tsx`), que deshabilita
  los controles hasta hidratar (si no, lo tocado antes se revierte en silencio).
- Precios escritos por personas: texto + `parseClpInput()`; nunca `<input type="number">` (lee "12.000" como 12).
- Comparar instantes como `Date`/números, nunca como texto (Supabase devuelve `+00:00`, JS `Z`).
- **Estadísticas**: agregaciones en funciones SQL `stats_*` (security invoker, agrupan en la zona del
  barbero, no en UTC). Ingresos = solo `completada`. Ideas = reglas en `src/lib/insights.ts` con umbrales
  en `THRESHOLDS`, tamaño de muestra y confianza; sin datos suficientes no se muestra nada.
  "Por volver" = 1,5–4× su intervalo propio (perdidos aparte). Períodos alineados a semanas/meses completos
  (`src/lib/periods.ts`); la barra en curso se marca. Nada de precisión falsa (proyecciones redondeadas).
  Cada idea declara `sampleUnit` (se muestra con `sampleLabel()`). Meta mensual en `barbers.monthly_revenue_goal`
  (null = sin meta); cálculos puros en `src/lib/business-metrics.ts` (`goalProgress`, `pareto` con mínimo
  10 clientes, `openDaysBetween`). Serie 2 de los gráficos = azul validado `#338ced`.
- **Privacidad (Ley 21.719)**: supresión = `anonymize_client()` + borrar la carpeta del cliente en Storage
  (`src/lib/anonymize.ts`); los anonimizados no aparecen en listas, búsquedas ni "mejores clientes", pero sus
  citas cuentan en las estadísticas. Bloqueados (`blocked_at`) fuera de toda lista para contactar. Conservación
  = `barbers.retention_years` (José: 3) vía `clients_past_retention()`; se puede anonimizar a mano en
  /app/privacidad y el cron mensual `/api/cron/retention` lo hace solo. Oposición a promociones desde /cita con
  `revoke_marketing_by_token` (service_role). Plazo de respuesta de referencia: 30 días corridos
  (`RESPONSE_DAYS`, de guías secundarias: confirmar en el texto oficial). Si cambia el aviso de privacidad,
  actualizar `PRIVACY_NOTICE_UPDATED`. Toda pantalla pública usa `PublicShell privacyHref`.
- Gráficos: seguir la skill `dataviz` (barras ≤24px, tabla "Ver datos"). Colores **solo por variables CSS** de
  `globals.css` (`--chart-1`, `--chart-2`, `--chart-partial`, `--chart-axis`, `--chart-cursor`, `--heat-*`), con un
  valor por modo, cada uno validado con su script sobre la tarjeta de ese modo: oscuro `--mode dark --surface
  "#161616"` (serie `#b98f35`), día `--mode light --surface "#fffdf8"` (serie `#a67c26`). El oro de la marca
  `#c9a96a` **no** pasa como serie (muy claro y grisáceo). Mapa de ocupación = 5 tramos ordinales dorados
  validados (`--ordinal`; en oscuro más lleno = más claro, en día más oscuro) + gris para cerrado.
- **Identidad visual JB.Barber (2026-12-05)**: **modo oscuro (por defecto) y modo día**, elegidos por dispositivo con
  el botón sol/luna (`ThemeToggle`, en el encabezado del panel, de las pantallas públicas y del login). Se guarda en
  la cookie `tema` (`src/lib/theme.ts`); el layout raíz la lee (`getTheme()`) y pinta `<html class="dark">` desde
  el servidor: sin parpadeo ni script en el `<head>`. No usar `next-themes` (solo lo usa `sonner.tsx`, que recibe
  el tema por prop). Paleta de marca como variables en `globals.css`: `:root` = día, `.dark` = oscuro. Los nombres
  son **roles**, no colores (`--negro` fondo, `--carbon` tarjetas/inputs, `--barra`, `--linea`, `--dorado`
  texto/íconos/bordes dorados, `--dorado-claro` hover, `--dorado-oscuro` seleccionado, `--marfil` texto, `--arena`
  secundario, `--apagado`, `--inactivo`, `--bien` variación favorable): en día `--negro` es papel claro y `--marfil`
  tinta. El relleno dorado de botones es `--primary` (`#c9a96a` en ambos modos, texto `primary-foreground`);
  **`text-primary` no se usa** (no se lee sobre papel): texto dorado = `text-dorado`. Sin hex sueltos en componentes.
  Utilidades Tailwind (`bg-carbon`, `text-arena`, …) y tokens de shadcn apuntan a esas variables. Utilidades `title-display` (Big Shoulders 800 mayúsculas) y `eyebrow`
  (etiqueta dorada espaciada). Fuentes **guardadas en el repo** con `next/font/local` (`src/app/fonts/`: subset
  latino variable bajado una vez de Google Fonts, con su licencia OFL): Montserrat (texto), **Big Shoulders con
  `opsz` 72** (Google renombró "Big Shoulders Display"), Bodoni Moda solo monograma y portada. **No volver a
  `next/font/google`**: Turbopack rompe el build cuando Google responde con links `/l/font?kit=…&…`
  (vercel/next.js#99114, pasó el 2026-12-10), y eso tumbaría deploys de Vercel al azar. Para cambiar una fuente,
  bajar el `.woff2` latino y verificar sus ejes (tabla `fvar`). Logos en `src/components/brand.tsx` (`Wordmark`, `Seal`; "EST. 06 — CASABLANCA"); en
  SVG la fuente y el color van por clase (`font-sans`, `fill-dorado`, `stroke-dorado`), nunca por nombre ni hex. Botón de marca: `size="cta"` (54 px);
  secundario dorado en pantallas públicas: `PUBLIC_OUTLINE`. Encabezados públicos: `PublicTitle`.
  `favicon.ico`, `icon.png` y `apple-icon.png` (en `src/app/`) se generaron renderizando Bodoni Moda con Chromium.
  Reservas web quedan **pendientes**: la pantalla tras reservar dice "¡Hora reservada!", y "¡Reserva
  confirmada!" solo cuando el barbero la confirma.
- **Mensajes a clientes (Fase 8)**: por WhatsApp manual (`wa.me` con el texto listo); "Mensajes por
  enviar" en Hoy (`src/lib/pending-messages.ts`, reglas puras en `src/lib/reminders.ts`): recordatorio
  del día anterior y de las próximas 3 h (si se reservó antes de ese día), lista de espera con horas
  libres y pedir reseña (completadas de los últimos 7 días, solo con `marketing_consent`, una vez por
  cliente; todo pedido de reseña incluye cómo dejar de recibir mensajes). Al tocar "Enviar" se registra
  en `reminder_log`, con "Deshacer". Nunca a bloqueados ni anonimizados (`isContactable()`).
- "Por confirmar" (Hoy y globo de la barra) = **todas las citas futuras en `pendiente`**: reservas web
  y cambios de hora hechos por el cliente desde su link.
- Correo al barbero (Resend, `src/lib/email.ts`): aviso de reserva nueva o cambio de hora, **sin datos
  del cliente** (solo servicio y hora), enviado con `after()` para no demorar la respuesta.
- **Cambio de hora desde /cita (Fase 5c)**: mismo plazo que cancelar (contado desde la hora actual),
  la hora nueva debe estar en `freeSlotsFor(publicBooking, excludeAppointmentId)` y la cita vuelve a
  `pendiente` con nota de la hora anterior. Lista de espera pública en `/reservar/[slug]/espera`
  (mismo rate limit y Turnstile); el barbero avisa por WhatsApp desde Hoy o `/app/espera`.
- **Predicciones (Fase 9)**: interruptor `barbers.ml_enabled` (apagado por defecto) en Estadísticas.
  La web solo muestra corridas **promovidas** (`src/lib/ml.ts`); las reglas de promoción viven en
  `data-science/src/jb_ml/config.py` (90+ días, división temporal, muestras mínimas, ganarle al
  baseline y mejora consistente por bootstrap). El job solo lee fechas/estado/servicio de las citas
  (nunca nombres, teléfonos ni notas), excluye clientes bloqueados y filtra `barber_id` en toda
  consulta. Con el interruptor encendido, el aviso público de privacidad agrega una línea. El riesgo de
  inasistencia es una estimación: la app no toma decisiones con él. ML real solo con ~3–6 meses de
  datos reales; la cuenta demo (`seed-demo -- --refresh`) sirve para probar el pipeline.
- **Reportes (Fase 7b)**: `/app/reportes/excel?mes=YYYY-MM|todo` y `/app/reportes/pdf?mes=YYYY-MM`
  (route handlers con `requireBarber()`, RLS). Excel sin notas y sin clientes anonimizados ni bloqueados;
  PDF solo con totales (mismos `stats_*` que Estadísticas, `summarize()` en `business-metrics.ts`).
  Consultas que pueden pasar de 1000 filas: paginar (`fetchAll()` en `src/lib/report-data.ts`).
- Sin comentarios obvios; comentar solo el porqué no evidente.

## Entorno — trampas conocidas

- **Git "dubious ownership"** en esta carpeta: usar
  `git -c "safe.directory=C:/Users/basua/OneDrive/Documentos/New project/jose_barberia" <cmd>`.
  **No** modificar la config global de git.
- El repo padre `New project/` contiene otros proyectos: **nunca commitear ahí**.
- **No hay Docker** → no hay `supabase start`. Se usa **Supabase Cloud** (región São Paulo).
- Secretos solo en `web/.env.local` (ignorado por git). **No pedir ni pegar** la secret key
  ni `SUPABASE_DB_URL` en el chat; los scripts los leen del archivo.
- npm 11 bloquea `postinstall` no aprobados (`npm install-scripts ls`).
- Al probar la app con `next start`, detener el proceso al terminar.
- Edge no está instalado en este PC: el e2e corre con `E2E_CHROMIUM` (ver Comandos).
- En Git Bash, Python escribe en cp1252 si la salida no es la consola: `jb_ml` fuerza UTF-8; en
  scripts sueltos usar `PYTHONUTF8=1`.
- Al editar con scripts de shell, las barras invertidas de regex (`\s`, `\d`) se pierden con facilidad:
  usar la herramienta de edición o heredocs con `<<'EOF'`.

## Proceso de trabajo

- Una fase a la vez. Al cerrar cada fase entregar: (a) resumen, (b) cómo probarlo,
  (c) 2-3 decisiones clave en ≤5 líneas, (d) qué podría salir mal. **Esperar confirmación** de José.
- Commits pequeños y descriptivos en español, sin mezclar fases; terminar con la línea
  `Co-Authored-By` que corresponda. No hacer push sin pedirlo: **push a `master` = deploy a producción**.
- Autor de los commits: el correo de las cuentas de José (GitHub/Vercel), fijado en la config **local** del repo
  desde el 2026-12-07. En Vercel Hobby con repo privado, un push cuyo último commit no se puede atribuir al
  dueño queda *Blocked* (pasó el 2026-12-03 con el correo de la PUCV). No cambiar la config global.
- Demostrar en vez de afirmar: tests, mutation testing manual, `curl` contra el servidor.

## Estado de las fases

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Scaffold Next.js + TS + Tailwind + shadcn + clientes Supabase | ✅ |
| 1 | Esquema + RLS + exclusion constraints + auth + tests + verificación e2e | ✅ aplicado en Supabase (sa-east-1), `db:verify` 10/10 |
| 2 | Configuración del negocio (horarios, bloqueos, slug, buffer) y CRUD de servicios | ✅ aprobada por José |
| 3 | Clientes: E.164, foto en Storage (tipo real y tamaño), favoritos | ✅ aprobada; auditoría con e2e en navegador |
| 4 | Agenda diaria/semanal, CRUD de citas, horas libres (incluye test de cambio de horario de Chile) | ✅ aprobada; José la usa desde el celular por Wi-Fi |
| 5 | `/reservar/[slug]`: Turnstile, consentimiento, rate limiting, link por `public_token` | ✅ aprobada por José (2026-10-18). Incluye .ics, aviso de privacidad y "Reservas web por confirmar" en Hoy |
| 5b | **Privacidad (Ley 21.719, vigente desde 1-dic-2026)**: exportar/anonimizar/bloquear cliente, quitar promociones en 1 clic desde /cita, aviso según art. 14 ter, plazo de conservación (anonimizar inactivos), procedimiento de brechas y registro de solicitudes. **Sin** casilla de permiso de fotos ni aviso en notas (decisión de José, 2026-10-18); el aviso de privacidad sí menciona las fotos. Incluye mover `timerange` a esquema `private` | ✅ aprobada por José (2026-11-26) |
| 5c | Reserva online v2: el cliente **cambia la hora desde su link** (mismo plazo que cancelar) y **lista de espera** (aviso manual por WhatsApp hasta automatizar con la 8) | ✅ implementada 2026-12-03 (migración `20261203140000`, aplicada); espera revisión de José |
| 6 | Migración desde SQLite | ❌ descartada: la Flask solo tenía datos de prueba (José, 2026-10-08) |
| 7b | Reportes: **exportar citas/clientes a Excel** y **reporte mensual en PDF** | ✅ implementada 2026-12-03 (Estadísticas → Descargar reportes); espera revisión de José |
| 7 | Dashboard con métricas en SQL (GROUP BY) + Recharts | ✅ adelantada (antes de la 5) a pedido de José: `/app/estadisticas` + ideas por reglas + cuenta demo; v2: meta del mes, ingreso por hora abierta, perdido por inasistencias, mejores clientes 80/20 + alerta VIP, nuevos vs recurrentes |
| 8 | Recordatorios WhatsApp 24 h / 2 h con Vercel Cron, idempotentes; aviso al barbero de reserva nueva; **pedir reseña después de la cita** (link de reseña en Negocio; automático solo a quien aceptó promociones) | ✅ implementada 2026-12-03 con `wa.me` manual ("Mensajes por enviar" en Hoy, registro en `reminder_log`) + correo al barbero por Resend; espera revisión de José. API pagada de WhatsApp: opcional después |
| 9 | Data Science en `data-science/`: andamiaje + interruptor `ml_enabled`; predicciones visibles solo con `ml_runs.promoted` que gane al baseline | ✅ andamiaje 2026-12-03: modelos de inasistencia y demanda, probados con la demo (ambos promovidos con datos ficticios). La cuenta real sigue con el interruptor apagado: **no encenderlo hasta 3–6 meses de datos reales**. El job se corre a mano (mensual) |
| 10 | Deploy en Vercel, RLS en prod, backups, monitoreo | 🟡 código listo 2026-12-03: crons (`/api/cron/daily`, `/api/cron/retention`), `/api/health`, cabeceras de seguridad, log de errores, aviso de variables faltantes. Supabase reactivado y migraciones aplicadas. **Falta (José)**: importar en Vercel, variables, `CRON_SECRET`, dominio en Resend, Turnstile real, planes Pro, monitor de uptime (pasos en README) |
| 11 | Abrir a otros barberos / dueños con varios barberos / cobro | ❌ **fuera de este repo**. Este producto queda para barbero individual. Escalar = otra app, usando esta como prototipo |


### Pendientes inmediatos (antes de la Fase 2)
- ✅ Proyecto Supabase en **São Paulo (sa-east-1)**; `.env.local` completo; Auth configurado en el panel.
- ✅ Migración aplicada, tipos regenerados desde la BD real, `db:verify` 10/10.
- ✅ Cuenta de José creada con `npm run create-owner` (admin API, ya confirmada). El registro
  por `/signup` falló: el SMTP por defecto de Supabase devolvió 500 "Error sending confirmation email".
- ✅ Registros desactivados en Supabase (`disable_signup: true`) y `/signup` eliminado de la app.
- ✅ Fase 4: crear un bloqueo que choca con citas avisa cuáles.
1. Antes de producción: SMTP propio (p. ej. Resend) para recuperar contraseña; revisar Logs → Auth.
2. Antes de producción: claves reales de Turnstile (Cloudflare, con el dominio de Vercel) y revisar el
   aviso de privacidad (`/reservar/[slug]/privacidad`) con un abogado.
3. ✅ Clientes con citas no se pueden borrar (FK): la supresión es la anonimización de la Fase 5b.
4. Borrar la cuenta de un barbero no borra sus fotos en Storage (no hay FK): limpiar por carpeta.

Nota: en desarrollo Next registra los argumentos de Server Actions; está desactivado con
`logging.serverFunctions: false` en `next.config.ts`. No reactivarlo (filtra contraseñas/PII).

### Herramientas
- `knip` (`npx knip`) detecta código sin uso, pero marca `prettier` y `supabase` como devDependencies
  sin uso: es falso positivo, `scripts/db.mts` los ejecuta por ruta. No desinstalarlos.

### Deuda técnica menor
- `time_subtype_diff` y `timemultirange` aparecen en `Functions` de la API: moverlas (con el tipo
  `timerange`) a un esquema privado en una migración futura.

### Decisiones abiertas
- Plan Supabase: el gratuito se pausa tras 7 días sin uso y no tiene backups diarios →
  **pasó el 2026-10-22** (proyecto pausado; su dominio ni resuelve DNS). Pro antes de producción.
  Se reactivó el 2026-12-03 (Resume project) y se aplicaron las migraciones de las fases 8–9. Sigue en el
  plan gratuito: **se vuelve a pausar tras 7 días sin uso** hasta pasar a Pro.
- Vercel: su DPA solo cubre Pro/Enterprise → Pro para uso real.
- Correos de Auth en producción necesitan SMTP propio (el de Supabase tiene un límite muy bajo).
