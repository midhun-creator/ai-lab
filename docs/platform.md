# Platforms, environment and data portability

**Standard (permanent):** AI LAB must run on macOS, Windows and Linux, on both x86-64 and ARM64, from a fresh clone with no manual environment rebuilding. Every change to infrastructure, scripts or tooling must keep that true. See [the checklist](#checklist-for-every-future-change) at the end.

## Supported platforms

| OS | Docker runtime | CPU | Status |
|---|---|---|---|
| macOS 14+ | OrbStack or Docker Desktop | Apple Silicon (arm64), Intel (amd64) | Developed and tested here (Apple Silicon + OrbStack) |
| Windows 10/11 | Docker Desktop with the WSL2 backend | x86-64 | Supported: every component has a native win32-x64 build. Run from PowerShell or inside WSL2 |
| Windows 11 on ARM | Docker Desktop (WSL2) | arm64 | Use **WSL2 (Ubuntu)**. argon2 has no native win32-arm64 binary (see limitations) |
| Linux (Ubuntu 22.04+, Debian 12+, Fedora 39+) | Docker Engine + Compose plugin | x86-64, arm64 | Supported |

Why it works everywhere (verified, not assumed):

- **Container images:** every image is pinned and publishes `linux/amd64` and `linux/arm64`. This was checked against the registry manifests on 2026-12-08, so each machine runs its native architecture with no emulation:

  | Image | Platforms in manifest |
  |---|---|
  | `postgres:17-alpine` | amd64, arm64, 386, arm/v6, arm/v7, ppc64le, riscv64, s390x |
  | `redis:7-alpine` | amd64, arm64, 386, arm/v6, arm/v7, ppc64le, riscv64, s390x |
  | `rustfs/rustfs:1.0.7` | amd64, arm64 |
  | `amazon/aws-cli:2.43.4` (bucket init) | amd64, arm64 |
  | `axllent/mailpit:v1.34` | amd64, arm64, 386 |
  | `alpine:3.22` (backup/restore helper) | amd64, arm64, and others |

- **Native Node modules:** `pnpm-lock.yaml` records the per-platform builds of `@swc/core`, `@tailwindcss/oxide`, `lightningcss` and `@rolldown/binding` for win32-x64, linux-x64/arm64 (glibc and musl) and darwin-x64/arm64. pnpm installs the right one for the machine. `argon2` ships prebuilt binaries for win32-x64, linux-x64, linux-arm64 and darwin-arm64.
- **Prisma 7** uses the JavaScript `@prisma/adapter-pg` driver, so there is no query-engine binary to match. Only the migration engine is downloaded at install, for the current platform.
- **Scripts** are plain Node (`scripts/*.mjs`) or cross-platform CLI calls. There is no bash, PowerShell, `cp`, `openssl` or `sed`. Binary data is streamed by Node, never through shell redirection, which PowerShell would corrupt.
- **Line endings:** `.gitattributes` forces LF in the repository and in every working tree, overriding `core.autocrlf`. The repo contains no executable files; every script is run as `node script.mjs`, so executable bits never matter.

## Prerequisites

| Tool | Version | Install |
|---|---|---|
| Node.js | 22.12 or newer (see `.nvmrc`) | nodejs.org, nvm, or fnm |
| pnpm | 12.21.0 (pinned in `package.json`) | `corepack enable` (bundled with Node 22) or `npm install -g pnpm@12.21.0` |
| Docker | Compose v2 (`docker compose`) | OrbStack / Docker Desktop / Docker Engine + `docker-compose-plugin` |
| Git | any recent | — |

Installs fail fast on an unsupported Node version (`engineStrict` in `pnpm-workspace.yaml`). Always use `pnpm install --frozen-lockfile` on a new machine, so it installs exactly what the lockfile records.

## First run on a new machine

Run every command from the repository root. They are identical in PowerShell, Windows Terminal, WSL2, macOS and Linux shells.

```bash
pnpm install --frozen-lockfile
```

```bash
pnpm setup:env
```

This creates `infra/.env` and `apps/api/.env` from their examples and generates a random `JWT_SECRET`. It never overwrites existing files.

```bash
pnpm infra:up
```

This starts Postgres, Redis, RustFS storage and Mailpit, waits until all are healthy, and creates the storage bucket.

```bash
pnpm --filter @ailab/contracts build
```

```bash
pnpm db:deploy
```

This applies every committed migration in order.

```bash
pnpm db:seed
```

This step is optional. It adds demo accounts for development only.

```bash
pnpm dev
```

Web: http://localhost:5173 · API: http://localhost:3000/v1 · Mail: http://localhost:8025 · Storage console: http://localhost:9001

## Starting and stopping

| Action | Command |
|---|---|
| Start infrastructure (wait until healthy) | `pnpm infra:up` |
| Start the API and web app | `pnpm dev` |
| Show container status | `pnpm infra:ps` |
| Follow container logs | `pnpm infra:logs` |
| Stop infrastructure (data is **kept** in volumes) | `pnpm infra:down` |
| Stop the API and web app | `Ctrl+C` in the terminal running `pnpm dev` |

> ⚠️ Never run `docker compose down -v` against the real project. `-v` deletes the volumes, which means the database and every uploaded file.

## Database: migrations

| Situation | Command |
|---|---|
| New machine, or after pulling new migrations | `pnpm db:deploy` (applies pending migrations; never generates new ones) |
| You changed `schema.prisma` and need a new migration | `pnpm db:migrate` (creates and applies it; commit the new folder in `apps/api/prisma/migrations/`) |
| Check status | `pnpm --filter @ailab/api exec prisma migrate status` |

Migrations are plain SQL files in git, so every machine builds the identical schema. That includes hand-written parts such as the append-only audit-log trigger and the case-insensitive unique indexes.

## Data persistence

All state lives in named Docker volumes, never in bind mounts or host paths:

| Volume | Contents | Backed up |
|---|---|---|
| `ailab_pgdata` | PostgreSQL database | Yes |
| `ailab_storagedata` | Uploaded files (RustFS) | Yes |
| `ailab_redisdata` | Caches and short-lived job state | No (rebuilt automatically) |

The `ailab_` prefix comes from `COMPOSE_PROJECT_NAME`. Keep it the same on every machine.

## Backup and restore (moving data to another computer)

### On the old computer

```bash
pnpm backup
```

This writes `backups/<timestamp>/` with three files:

- `database.dump`: a PostgreSQL custom-format dump, taken online as a consistent snapshot.
- `storage.tar.gz`: the full contents of the storage volume. Storage pauses for a few seconds while it's archived.
- `manifest.json`: creation time, Postgres version, latest migration, and SHA-256 checksums.

To choose the output folder: `pnpm backup -- --out <folder>`.

Copy the whole backup folder to the new computer: USB drive, cloud drive, or `scp`.

### On the new computer

Do the [first run](#first-run-on-a-new-machine) steps up to and including `pnpm infra:up`. Skip `db:seed`. Then:

```bash
pnpm restore -- <path-to-backup-folder>
```

Without `--yes`, this verifies the checksums and prints what would be replaced. It changes nothing.

```bash
pnpm restore -- <path-to-backup-folder> --yes
```

This replaces the database in a single transaction, so it's all or nothing, then replaces the storage contents.

```bash
pnpm db:deploy
```

This applies any migrations newer than the backup.

Notes:

- The restore **replaces** everything in that Compose project: every table and every stored file. Take a backup of the target first if it has data you need.
- The same backup restores across architectures and operating systems: a dump made on an Apple Silicon Mac restores on Windows x86-64 and the reverse. The dump format and tar archive are platform-neutral.
- Restore into a separate project (for example to inspect a backup) with `--project <name>`. Set different ports through the variables in `infra/.env.example` so it doesn't collide with the running one.
- These procedures have been tested end to end: back up, restore into a separate project, verify rows and objects, tamper, restore again, then apply migrations.

## Configuration

- `infra/.env.example` covers container credentials, host ports and the project name.
- `apps/api/.env.example` documents every API setting.
- Inside Docker, services address each other by service name (`postgres`, `redis`, `storage`, `mailpit`); the bucket-init container already does this. The API and web app run natively for full speed and use `localhost` with the published ports.
- To run the API in a container later, point `DATABASE_URL`, `REDIS_URL`, `S3_ENDPOINT` and `SMTP_URL` at the service names. Set `S3_PUBLIC_ENDPOINT` to an address browsers can reach, which presigned URLs need.
- `API_PROXY_TARGET` (web dev server) changes where `/v1` is proxied. The default is `http://localhost:3000`.
- A port already in use is the most common problem on a new machine. Change it in `infra/.env` (for example `POSTGRES_PORT=5433`) and the matching URL in `apps/api/.env`.

## Known limitations

1. **Not yet run on physical Windows or Linux machines.** Portability is verified by image manifests, lockfile contents, native-module prebuild lists and code review, plus full tests on macOS arm64. The first person to set up on Windows or Linux should run `pnpm test` and report any problem.
2. **Windows on ARM (native, not WSL):** `argon2` has no prebuilt win32-arm64 binary. pnpm would compile it, which needs Visual Studio C++ build tools. Use WSL2 instead; it works out of the box.
3. **Windows performance:** keep the repository either on the Windows drive (run from PowerShell) or inside the WSL2 filesystem (`~/…`, run from WSL). Don't use a repo under `/mnt/c` from WSL; file access across that boundary is very slow.
4. **Linux:** your user must be in the `docker` group, or prefix commands with `sudo`. Install the Compose plugin (`docker-compose-plugin`); the old `docker-compose` v1 is not supported.
5. **RustFS is a young project (1.0.x).** It's pinned to 1.0.7. Upgrade deliberately and re-test backup and restore when you do.
6. **Backups cover development and staging.** Production backups (scheduled, off-site, retention policy, regular restore drills) are part of the deployment phase.
7. **Redis is not backed up,** by design (see Data persistence).

## Checklist for every future change

- [ ] New container image: pinned tag, and amd64 + arm64 confirmed from its manifest. Add it to the table above.
- [ ] New npm dependency with native code: has prebuilds for win32-x64, linux-x64/arm64 and darwin-arm64, or a pure-JS/WASM fallback.
- [ ] New script: Node (`.mjs`) or a cross-platform CLI. No bash/PowerShell-only syntax, no `cp`/`rm -rf`/`sed`/`openssl`, no shell redirection of binary data.
- [ ] No absolute or host-specific paths. Build paths with `node:path` from the repo root.
- [ ] New setting: added to the right `.env.example` with a comment and a working default.
- [ ] Container-to-container traffic uses Compose service names.
- [ ] New persistent data lives in a named volume and is covered by `pnpm backup`/`pnpm restore`.
- [ ] Schema change ships as a committed migration.
