# JB Barbería

App web para barberos independientes (1 cuenta = 1 barbero): agenda, clientes,
reserva online por link público (con cambio de hora y lista de espera), recordatorios por
WhatsApp, estadísticas, reportes en Excel/PDF y predicciones (beta) del propio negocio.

- **App:** `web/` — Next.js 16 + TypeScript + Tailwind + shadcn/ui.
- **Base de datos:** `supabase/migrations/` — Postgres en Supabase con RLS en todas las tablas.
- **Predicciones:** `data-science/` — Python (pandas, scikit-learn); ver su [README](data-science/README.md).
- **Contexto técnico, reglas y estado de las fases:** [`CONTEXTO_IA.md`](CONTEXTO_IA.md).

## Puesta en marcha

```bash
cd web
npm install
cp .env.local.example .env.local   # completar con las claves del proyecto Supabase
npm run dev                         # http://localhost:3000
```

La cuenta del barbero se crea con `npm run create-owner` (los registros públicos están cerrados).

## Validación

```bash
npm run lint && npm run typecheck && npm test   # sin red ni Docker
npm run e2e                                     # navegador real (Edge) contra Supabase
cd ../data-science && .venv/Scripts/python -m pytest   # modelos, con datos sintéticos
```

Sin Edge instalado, el e2e usa un Chromium local: `npm run build` y luego
`E2E_CHROMIUM="<ruta a chrome.exe>" npx playwright test` (Chromium de Playwright: `npx playwright install chromium`).

## Despliegue (Vercel)

El código está en GitHub (privado): `Josebasualto06/jose-barberia`. Vercel lo importa desde ahí
y vuelve a desplegar con cada push a `master`.

1. **Vercel → Add New → Project** → importar el repo. **Root Directory: `web`** (la app no está en la raíz).
2. **Variables de entorno**, copiadas de `web/.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (marcar *Sensitive*)
   - `NEXT_PUBLIC_SITE_URL` = la URL de Vercel (`https://….vercel.app`)
   - `TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY`: sin ellas, en producción la reserva online queda desactivada
   - `CRON_SECRET` (marcar *Sensitive*): texto largo y aleatorio. Sin él, las tareas programadas no corren
   - `RESEND_API_KEY` (*Sensitive*) y `EMAIL_FROM` (opcionales): correo de aviso de reservas nuevas
   - **No** subir `SUPABASE_DB_URL`: solo sirve para aplicar migraciones desde el PC.

   Las `NEXT_PUBLIC_*` quedan fijas al compilar: si cambian, hacer *Redeploy*. Si falta alguna
   variable, el log de Vercel lo dice al arrancar (líneas `[config] Falta ...`).
3. **Supabase → Authentication → URL Configuration:** Site URL = la URL de Vercel; en Redirect URLs
   agregar `https://<dominio>/auth/confirm` (sin borrar las de `localhost`).
4. **Cloudflare Turnstile:** agregar el dominio de Vercel al widget.
5. **Migraciones pendientes**, desde el PC antes del primer deploy: `npm run db:push -- --dry-run`,
   luego `npm run db:push` y `npm run db:types` (revisar que el diff de los tipos no cambie nada inesperado).
6. **Correo (Resend):** verificar el dominio en Resend. La misma cuenta sirve como SMTP propio de Supabase
   (Authentication → Emails → SMTP Settings) para recuperar contraseñas.
7. **Monitoreo:** un monitor gratuito (UptimeRobot, Better Stack) contra `https://<dominio>/api/health`
   avisa por correo si la app o la base de datos se caen (responde 503). Los errores del servidor quedan
   en Vercel → Logs, buscando `[error]`.

### Tareas programadas (Vercel Cron, en `web/vercel.json`)

| Ruta | Cuándo (UTC) | Qué hace |
|---|---|---|
| `/api/cron/daily` | todos los días 07:00 | Borra la huella de IP de los intentos de reserva con más de 24 h y las anotaciones de la lista de espera cuyo día ya pasó (lo que promete el aviso de privacidad) |
| `/api/cron/retention` | día 1 de cada mes 08:00 | Anonimiza a los clientes que superan el plazo de conservación de su barbero (con fotos) |

Vercel las llama con `Authorization: Bearer $CRON_SECRET`; sin ese encabezado responden 401. En el plan
Hobby corren una vez al día como máximo y con hasta una hora de desfase, suficiente para estas dos.

`web/vercel.json` deja las funciones en São Paulo (`gru1`), junto a la base de datos (el plan Hobby
admite una sola región). Antes de atender clientes reales: Supabase Pro (backups diarios, sin pausas),
Vercel Pro (su contrato de datos solo cubre Pro) y SMTP propio (ver `CONTEXTO_IA.md`).

La app Flask original se retiró; sigue disponible en el historial de git.
