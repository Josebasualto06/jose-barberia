# JB Barbería

App web para barberos independientes (1 cuenta = 1 barbero): agenda, clientes,
reserva online por link público y estadísticas del propio negocio.

- **App:** `web/` — Next.js 16 + TypeScript + Tailwind + shadcn/ui.
- **Base de datos:** `supabase/migrations/` — Postgres en Supabase con RLS en todas las tablas.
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
npm run e2e                                     # navegador real contra Supabase
```

## Despliegue (Vercel)

El código está en GitHub (privado): `Josebasualto06/jose-barberia`. Vercel lo importa desde ahí
y vuelve a desplegar con cada push a `master`.

1. **Vercel → Add New → Project** → importar el repo. **Root Directory: `web`** (la app no está en la raíz).
2. **Variables de entorno**, copiadas de `web/.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (marcar *Sensitive*)
   - `NEXT_PUBLIC_SITE_URL` = la URL de Vercel (`https://….vercel.app`)
   - `TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY`: sin ellas, en producción la reserva online queda desactivada
   - **No** subir `SUPABASE_DB_URL`: solo sirve para aplicar migraciones desde el PC.

   Las `NEXT_PUBLIC_*` quedan fijas al compilar: si cambian, hacer *Redeploy*.
3. **Supabase → Authentication → URL Configuration:** Site URL = la URL de Vercel; en Redirect URLs
   agregar `https://<dominio>/auth/confirm` (sin borrar las de `localhost`).
4. **Cloudflare Turnstile:** agregar el dominio de Vercel al widget.

`web/vercel.json` deja las funciones en São Paulo (`gru1`), junto a la base de datos (el plan Hobby
admite una sola región). Antes de atender clientes reales: Supabase Pro, Vercel Pro y SMTP propio
(ver `CONTEXTO_IA.md`).

La app Flask original se retiró; sigue disponible en el historial de git.
