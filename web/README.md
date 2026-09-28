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
- `npm run lint` — ESLint.

## Estado

Fase 0 completada: scaffold, TypeScript estricto, Tailwind, shadcn/ui y
clientes de Supabase separados por contexto (browser/server/admin). Las
migraciones SQL, RLS y Auth llegan en la Fase 1.
