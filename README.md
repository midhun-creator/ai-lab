# AI LAB

AI LAB is an AI-powered learning management system and digital programming laboratory for colleges. The web app comes first; a mobile app will use the same API.

- **Engineering docs (source of truth):** [docs/](docs/README.md)
- **Stack and reasons:** [docs/adr/0001-stack.md](docs/adr/0001-stack.md)

## Repository layout

```
apps/api            NestJS (Fastify) REST API · Prisma · PostgreSQL
apps/web            React 19 · Vite · TanStack Router/Query · Tailwind v4
packages/contracts  Shared zod schemas, permissions and error codes (web, mobile, API)
infra/              Docker Compose for local Postgres, Redis, object storage, Mailpit
scripts/            Cross-platform Node scripts: env setup, backup, restore
docs/               Requirements, permission matrix, state machines, data model, API conventions
```

## Setup and daily use

Works on macOS, Windows and Linux (amd64 and arm64). The full guide covers supported platforms, start/stop, migrations, backup/restore and known limitations: **[docs/platform.md](docs/platform.md)**.

Quick start (Node 22.12+, pnpm 12, Docker with Compose v2):

```bash
pnpm install --frozen-lockfile
```

```bash
pnpm setup:env
```

```bash
pnpm infra:up
```

```bash
pnpm --filter @ailab/contracts build
```

```bash
pnpm db:deploy
```

```bash
pnpm db:seed
```

```bash
pnpm dev
```

- Web: http://localhost:5173 (proxies `/v1` to the API)
- API: http://localhost:3000/v1, e.g. `/v1/health/ready`
- Mail (dev inbox): http://localhost:8025
- Storage console: http://localhost:9001

Demo accounts and the development password are listed at the top of [apps/api/prisma/seed.ts](apps/api/prisma/seed.ts). Stop the infrastructure with `pnpm infra:down`; data is kept.

## Checks

```bash
pnpm typecheck
```

```bash
pnpm test
```

API tests run against a real PostgreSQL database (`ailab_test`, recreated on every run), so `pnpm infra:up` must be running.

```bash
pnpm build
```

## Rules for contributors (human or AI)

Read [docs/README.md](docs/README.md) before changing code. In short:

1. The backend decides everything. Clients only display results.
2. Every state change is a named domain operation that checks permission, state and time on the server.
3. Accepted academic records are versioned and never overwritten. The audit log is append-only.
4. Request and response shapes live in `packages/contracts`. Change them there first.
5. Every schema change is a Prisma migration. Every feature ships with tests.
