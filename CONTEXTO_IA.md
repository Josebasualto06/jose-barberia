# Contexto para IA — JB Barbería

> Lee esto antes de tocar código. Estado al 2026-11-26. Si algo aquí contradice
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

La Fase 5b (privacidad) quedó **aprobada** el 2026-11-26.

## Estructura del repo

```
jose_barberia/                 ← repo git propio (NO el repo padre "New project/")
├── supabase/                  ← esquema = contrato compartido entre web/ y data-science/
│   ├── config.toml            ← config local endurecida (auth, storage 5 MiB)
│   ├── migrations/            ← SQL versionado (init → … → 20261022130000_private_range_type.sql)
│   └── templates/confirmation.html  ← email con token_hash
├── web/                       ← app Next.js (todo el código nuevo vive aquí)
│   ├── src/app/(auth)/        ← login, actions.ts (Server Actions)
│   ├── src/app/app/           ← área protegida (/app)
│   ├── src/app/auth/confirm/  ← route handler de confirmación de email
│   ├── src/lib/supabase/      ← server.ts | admin.ts | proxy.ts | database.types.ts
│   ├── src/lib/validation/    ← esquemas zod compartidos cliente/servidor
│   ├── src/proxy.ts           ← Next 16: reemplaza a middleware.ts
│   ├── scripts/               ← db.mts (push/types), verify-rls.mts (e2e)
│   └── tests/                 ← db/ (PGlite + shim Supabase), unit/
└── data-science/              ← aún no existe (Fase 9)
```

## Stack y versiones (verificadas)

- Next.js **16.3** (App Router, Turbopack), React 19, TypeScript `strict`, Tailwind v4.
- shadcn/ui preset `base-nova` → componentes sobre **Base UI** (`@base-ui/react`), no Radix.
  `Button` no tiene `asChild`; para links usar `buttonVariants()` sobre `<Link>`.
- Supabase: `@supabase/supabase-js` 2.117, `@supabase/ssr` 0.12, CLI 2.118 (devDependency).
- zod **4** (`z.email()`, `z.flattenError()`), react-hook-form 7 + `@hookform/resolvers` 5.
- Vitest 5 + PGlite 0.5 para tests. Node 24, npm 11.
- Pendiente: Recharts (Fase 7), Python 3.11+ con pandas/scikit-learn/statsmodels (Fase 9).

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
| `npm test` | ~190 tests: RLS/constraints/triggers en PGlite + unitarios (incl. cambio de hora de Chile). Sin Docker ni red |
| `npm run e2e` | Build + recorrido completo en navegador real (Edge, vista celular) con cuenta temporal contra Supabase; falla ante cualquier error de JS |
| `npm run typecheck` / `npm run lint` / `npm run build` | Validación; deben quedar en verde antes de commitear |
| `npm run db:push -- --dry-run` | Muestra migraciones pendientes contra Supabase Cloud |
| `npm run db:push` | Aplica migraciones (usa `SUPABASE_DB_URL`, redacta la contraseña) |
| `npm run db:types` | Regenera `database.types.ts` desde la BD real |
| `npm run db:verify -- --yes` | E2E contra Supabase real: 2 cuentas, acceso cruzado, anon, RPC de reserva pública cerrada, 10 reservas simultáneas (11 checks) |
| `npm run create-owner` | Crea la cuenta única del barbero (terminal interactiva) |
| `npm run seed-demo -- --yes` | Borra y recrea la cuenta DEMO (`demo@jb-barberia.example`) con ~700 citas ficticias realistas; imprime la contraseña. Nunca toca la cuenta real |

También funcionan desde la raíz del repo (`package.json` raíz reenvía a `web/`).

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
- Tablas `ml_*` y `reminder_log`: el barbero solo **lee**; escribe `service_role`
  (job de Python / cron). En `ml_insights` solo puede cambiar `dismissed`.

### Seguridad / RLS
- RLS activo en **todas** las tablas (`(select auth.uid())` en las políticas).
- `anon` **sin ningún privilegio**. Lo público (reserva, link de cita) pasa por
  Server Actions/Route Handlers que validan slug o `public_token` y usan `admin.ts`.
- **Con `admin.ts` no hay RLS: toda consulta filtra `barber_id` explícito** (ver `src/lib/agenda.ts`).
  Las funciones `book_public_appointment`, `cancel_public_appointment` y `register_booking_attempt`
  solo las ejecuta `service_role` (revocadas a `anon` y `authenticated`).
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
- Navegación del panel: Hoy, Agenda, Clientes, Ajustes (hub).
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
  `cancellation_notice_hours`.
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
  10 clientes, `openDaysBetween`). Serie 2 de los gráficos = naranja validado `#eb6834`.
- **Privacidad (Ley 21.719)**: supresión = `anonymize_client()` + borrar la carpeta del cliente en Storage
  (`src/lib/anonymize.ts`); los anonimizados no aparecen en listas, búsquedas ni "mejores clientes", pero sus
  citas cuentan en las estadísticas. Bloqueados (`blocked_at`) fuera de toda lista para contactar. Conservación
  = `barbers.retention_years` (José: 3) vía `clients_past_retention()`; hoy se anonimiza a mano en
  /app/privacidad, en la Fase 10 con un cron mensual. Oposición a promociones desde /cita con
  `revoke_marketing_by_token` (service_role). Plazo de respuesta de referencia: 30 días corridos
  (`RESPONSE_DAYS`, de guías secundarias: confirmar en el texto oficial). Si cambia el aviso de privacidad,
  actualizar `PRIVACY_NOTICE_UPDATED`. Toda pantalla pública usa `PublicShell privacyHref`.
- Gráficos: seguir la skill `dataviz` (una serie = un azul validado `#2a78d6`, barras ≤24px, tabla "Ver datos",
  validar colores con su script). Mapa de ocupación = 5 tramos ordinales validados + gris para cerrado.
- ML real (Fase 9) solo con ~3–6 meses de datos reales y superando un baseline; la cuenta demo sirve para
  probar el pipeline (`web/scripts/demo-data.ts`, determinista).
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

## Proceso de trabajo

- Una fase a la vez. Al cerrar cada fase entregar: (a) resumen, (b) cómo probarlo,
  (c) 2-3 decisiones clave en ≤5 líneas, (d) qué podría salir mal. **Esperar confirmación** de José.
- Commits pequeños y descriptivos en español, sin mezclar fases; terminar con la línea
  `Co-Authored-By` que corresponda. No hacer push sin pedirlo.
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
| 5c | Reserva online v2: el cliente **cambia la hora desde su link** (mismo plazo que cancelar) y **lista de espera** (aviso manual por WhatsApp hasta automatizar con la 8) | — después de 8 y 10 |
| 6 | Migración desde SQLite | ❌ descartada: la Flask solo tenía datos de prueba (José, 2026-10-08) |
| 7b | Reportes: **exportar citas/clientes a Excel** y **reporte mensual en PDF** | — al final (decisión 2026-11-26) |
| 7 | Dashboard con métricas en SQL (GROUP BY) + Recharts | ✅ adelantada (antes de la 5) a pedido de José: `/app/estadisticas` + ideas por reglas + cuenta demo; v2: meta del mes, ingreso por hora abierta, perdido por inasistencias, mejores clientes 80/20 + alerta VIP, nuevos vs recurrentes |
| 8 | Recordatorios WhatsApp 24 h / 2 h con Vercel Cron, idempotentes; aviso al barbero de reserva nueva; **pedir reseña después de la cita** (link de reseña en Negocio; automático solo a quien aceptó promociones) | — **prioridad** (José, 2026-11-26). Primera entrega: `wa.me` manual; API pagada opcional después |
| 9 | Data Science en `data-science/`: andamiaje + interruptor `ml_enabled`; predicciones visibles solo con `ml_runs.promoted` que gane al baseline | — se puede **preparar ahora**; no promover modelos hasta 3–6 meses de datos reales |
| 10 | Deploy en Vercel, RLS en prod, backups, monitoreo | — en curso (José, 2026-12-03): código en GitHub privado (`origin` → `Josebasualto06/jose-barberia`, rama `master`) y `web/vercel.json` (región `gru1`, junto a Supabase). Falta: reactivar Supabase, importar en Vercel y configurar Auth/Turnstile (pasos en README). El cron real de la 8 necesita prod |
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
3. Clientes con citas no se pueden borrar (FK). El aviso de privacidad ofrece eliminación: al primer pedido de supresión (Ley 19.628),
   implementar anonimización (nombre/teléfono/notas/foto) conservando las citas para estadísticas.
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
  Seguía pausado el 2026-12-03: se reactiva en el panel con **Resume project** hasta el **2027-01-20**
  (90 días desde la pausa); después solo queda bajar el backup y cargarlo en un proyecto nuevo.
- Vercel: su DPA solo cubre Pro/Enterprise → Pro para uso real.
- Correos de Auth en producción necesitan SMTP propio (el de Supabase tiene un límite muy bajo).
