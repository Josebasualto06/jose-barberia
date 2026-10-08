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

La app Flask original se retiró; sigue disponible en el historial de git.
