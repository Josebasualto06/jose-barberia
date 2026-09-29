# JB Barbería — web (Next.js + Supabase)

Reescritura de la app de gestión de la barbería (antes Flask/SQLite en `../`,
que se mantiene intacta como referencia y para la migración de datos de la
Fase 6). Esta carpeta es un proyecto Next.js independiente.

## Stack

- Next.js 16 (App Router) + TypeScript estricto + Tailwind CSS v4.
- shadcn/ui (preset `base-nova`) para componentes de UI.
- Supabase (Postgres + Auth + RLS + Storage) como backend.
- react-hook-form + zod para formularios y validación.
- Recharts para gráficos (se agrega en la fase del dashboard).

## Requisitos

- Node.js 18.18+ (probado con Node 24).
- Para desarrollo local de Supabase: [Docker Desktop](https://www.docker.com/products/docker-desktop/)
  y la [Supabase CLI](https://supabase.com/docs/guides/cli). **Pendiente de instalar en esta máquina** —
  hasta entonces, usa un proyecto de Supabase Cloud (gratis) y apunta las
  variables de entorno a él.

## Puesta en marcha

```bash
npm install
cp .env.local.example .env.local
# completa NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000).

### Con Supabase local (requiere Docker)

```bash
npx supabase start   # imprime URL y anon key para .env.local
npx supabase stop    # al terminar
```

### Con Supabase Cloud

1. Crea un proyecto en [supabase.com](https://supabase.com/dashboard).
2. Copia `Project URL` y `anon public key` desde *Project Settings → API* a `.env.local`.
3. La `service_role key` solo se usa en servidor (Route Handlers/Cron), nunca en el cliente.

## Estructura relevante

```
src/
  app/                  → rutas (App Router)
  lib/supabase/
    client.ts           → cliente para Client Components (browser, anon key)
    server.ts           → cliente para Server Components/Actions (anon key, respeta RLS)
    admin.ts            → cliente con service_role, SOLO para Route Handlers/Cron/Server Actions de confianza
  components/ui/        → componentes shadcn/ui
supabase/               → (se agrega en la Fase 1) migraciones SQL versionadas
```

## Scripts

- `npm run dev` — servidor de desarrollo.
- `npm run build` — build de producción.
- `npm run lint` / `npm run typecheck` — ESLint y TypeScript estricto.
- `npm test` — tests unitarios y de base de datos. Los de BD corren la
  migración real sobre **PGlite** (Postgres en WebAssembly) con un shim de
  Supabase (`tests/db/supabase-shim.sql`): no requieren Docker ni red.
- `npm run db:verify` — verificación end-to-end contra un Supabase real
  (dos cuentas, acceso cruzado, anon, 10 reservas simultáneas). Necesita
  `.env.local` con las tres claves; contra un proyecto remoto exige `--yes`:
  `npm run db:verify -- --yes`.
- `npm run db:types` — regenera `database.types.ts` desde el Supabase local.

## Base de datos

Migraciones en `../supabase/migrations` (raíz del repo: el esquema es el
contrato compartido entre esta app y el job de Data Science).

- Local: `npx supabase start` y luego `npx supabase db reset` para aplicar migraciones.
- Cloud: `npx supabase link --project-ref <ref>` y `npx supabase db push`.
- En producción, replicar en el dashboard lo que `config.toml` define para
  local: contraseña 8+ con dígitos, confirmación de email, template
  `supabase/templates/confirmation.html` y `Site URL`.
- **Registros abiertos**: cualquiera puede crear una cuenta (queda aislada
  por RLS, sin acceso a datos de otros). Si la instalación es solo para un
  barbero, desactiva "Allow new users to sign up" en Supabase tras crear la
  cuenta: bloquearlo solo en la app no sirve, porque la anon key es pública
  y permite llamar a Auth directamente.

## Estado

- Fase 0: scaffold, TypeScript estricto, Tailwind, shadcn/ui, clientes Supabase.
- Fase 1: esquema con RLS y exclusion constraints, auth (registro, login,
  confirmación de email, logout), `proxy.ts` con refresco de sesión.
