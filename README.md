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

## Run AI LAB on another laptop (step by step, no coding needed)

Follow every step in order. Copy each command exactly, paste it into the terminal and press **Enter**. Wait until it finishes before the next one.

### Step 1. Install these programs (once per laptop)

| Program              | Where to get it                                | Notes                                                                                                                               |
| -------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Git**              | https://git-scm.com/downloads                  | Mac: it offers to install itself the first time you type `git` in Terminal.                                                         |
| **Node.js 22 (LTS)** | https://nodejs.org                             | Choose the **22.x LTS** installer. Keep all default options.                                                                        |
| **Docker Desktop**   | https://www.docker.com/products/docker-desktop | Mac can use **OrbStack** (https://orbstack.dev) instead. Open it once and leave it running.                                         |
| **GitHub access**    | https://github.com                             | The repo is private: the owner must invite your GitHub account first (repo **Settings → Collaborators**). Accept the e-mail invite. |

Windows: during the Docker install, keep **"Use WSL 2"** ticked and restart when asked.

### Step 2. Open a terminal

- **Mac:** press `Cmd + Space`, type **Terminal**, press Enter.
- **Windows:** press Start, type **PowerShell**, press Enter.

### Step 3. Turn on pnpm (once per laptop)

```bash
corepack enable
```

Windows: if this says "access denied", open PowerShell with right-click → **Run as administrator** and repeat.

### Step 4. Download the project

```bash
git clone https://github.com/midhun-creator/ai-lab.git
```

If a browser window asks you to sign in to GitHub, use the invited account. Then go into the folder:

```bash
cd ai-lab
```

### Step 5. Install and prepare (first time only)

Make sure Docker Desktop (or OrbStack) is open and running. Then run these one by one:

```bash
pnpm install --frozen-lockfile
```

If it asks to download pnpm, type `Y` and press Enter.

```bash
pnpm setup:env
```

```bash
pnpm infra:up
```

The first time this downloads the database and other services; it can take a few minutes.

```bash
pnpm --filter @ailab/contracts build
```

```bash
pnpm db:deploy
```

```bash
pnpm db:seed
```

### Step 6. Start the app

```bash
pnpm dev
```

Wait about 20 seconds, then open **http://localhost:5173** in Chrome, Edge or Safari. Keep this terminal open while you use the app; press `Ctrl + C` in it to stop.

### Step 7. Sign in

Demo usernames: `t.rahul` and `t.anitha` (teachers; `t.rahul` has the Integrity demo), `s.2401` … `s.2412` (students). Ask the project owner for the demo password (it is set by `SEED_PASSWORD` in `apps/api/.env`).

Optional one-click sign-in: create a file `apps/web/.env.development.local` with the line `VITE_DEV_LOGIN_PASSWORD=` followed by the demo password, then restart `pnpm dev`.

### Every day after the first time

1. Open Docker Desktop (or OrbStack).
2. Open the terminal and run `cd ai-lab`.
3. Run these one by one:

```bash
git pull
```

```bash
pnpm install --frozen-lockfile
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
pnpm dev
```

When finished for the day (data is kept):

```bash
pnpm infra:down
```

### If something goes wrong

| Problem                                                    | Fix                                                                  |
| ---------------------------------------------------------- | -------------------------------------------------------------------- |
| `pnpm: command not found`                                  | Run `corepack enable` again, then close and reopen the terminal.     |
| `node: command not found` or "Node 22.12+ required"        | Install Node.js 22 LTS, reopen the terminal, check with `node -v`.   |
| `Cannot connect to the Docker daemon`, or `infra:up` fails | Docker is not running. Open it, wait until it is running, try again. |
| Port 5432, 3000 or 5173 "already in use"                   | Restart the laptop, open only Docker, try again.                     |
| Page does not load                                         | The `pnpm dev` terminal was closed. Run `pnpm dev` again.            |
| Sign-in fails                                              | Run `pnpm db:seed` again.                                            |
| `Repository not found` when cloning                        | Accept the GitHub invite, and sign in with that account.             |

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
