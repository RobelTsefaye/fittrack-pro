# FitTrack Pro

Intelligent fitness tracking app — portfolio project.

## Tech Stack
Next.js 14 (App Router), TypeScript, Tailwind CSS, shadcn/ui, Prisma, PostgreSQL, NextAuth.js v5, Zod, three.js

## Commands
- `npm run dev` — start dev server
- `npm test` — Vitest unit tests (`src/**/__tests__/*.test.ts`); `npm run typecheck`; `npm run lint`
- `npx tsx scripts/seed-demo.ts <email>` — local-only demo data (PPL plan, 6 weeks of workouts, body weight) for UI previews; refuses non-localhost DBs
- `npm run format -- <files>` — Prettier (opt-in per file; repo is not mass-formatted to avoid branch conflicts)
- `npx prisma dev` — start local Prisma Postgres + run migrations
- `npx prisma studio` — database GUI
- `npx prisma migrate dev` — create/apply migrations (development)
- `npm run db:migrate` — `prisma migrate deploy` (apply existing migrations, e.g. production)
- `npm run db:push` — `prisma db push` (sync **entire** `schema.prisma` to DB without migration files — use when you see **missing column** errors locally)
- `npx prisma generate` — regenerate Prisma client (also runs on `npm install` via `postinstall` and before `next build`)
### “Column X does not exist” (e.g. `workouts.planSessionId`)
The app schema is ahead of your database. After `DATABASE_URL` is set, run **`npm run db:push`** (simplest for local) **or** **`npm run db:migrate`** (applies `prisma/migrations`). Then restart `npm run dev`.

## Architecture
- `src/app/` — Next.js pages and API routes
- `src/app/api/ai/` — structured JSON for LLMs (`coach-context`, `training-summary`, `progress-report`, `recommendations`); see `project-docs/ai-api.md`
- **API tokens** (Settings): `Authorization: Bearer ftp_…` for `/api/ai/*` and `/api/export` without a browser session  
- **Claude Desktop (persistent):** `mcp/fittrack-mcp` — MCP server; configure URL + token once in `claude_desktop_config.json` (see `mcp/fittrack-mcp/README.md`)
- `src/features/` — feature-specific code (components, actions, schemas)
- `src/services/` — business logic layer
- `src/components/` — shared UI components (shadcn/ui in components/ui/)
- `src/lib/` — utilities (prisma client, auth config, constants)
- `prisma/` — database schema and migrations
- **Mobile:** Safari / “Add to Home Screen”; rest timer = wall-clock + `sessionStorage` (no native iOS shell).

## Key Patterns
- Zod validation on all inputs (shared client/server)
- Server actions for mutations, route handlers for queries
- API route handlers: `export const GET = withApi(async function GET(...) { const userId = await requireUserId(); ... })` — see `src/lib/api/route-handler.ts`
- Feature-based folder organization
- Type-safe end-to-end via Prisma generated types
- Route groups: `(auth)` for public, `(app)` for protected routes

## Design
Iron and plates: neutral UI, colour only from the training (`--tone`, `src/lib/split-hue.ts`). See `project-docs/design.md`.

## Training logic
Suggestions, today, rests, records, finishing: rules in `project-docs/training-logic.md`; keep it and the tests in step with the code.

## Documentation
All project docs in `project-docs/` — keep updated when making changes.
