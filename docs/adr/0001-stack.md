# ADR 0001 — Technology stack

- **Status:** Accepted (2026-12-08)
- **Deciders:** Project leads, with Claude as the implementer

## Context
Claude writes all the code. The team reviews and tests it. We need the best long-term quality: one coherent system, a website first, a mobile app later that shares the same backend, perfectly synchronised data, a polished UI, and strong security. We have a short first deadline (Dec 28, 2026), so the stack must also be productive and well understood by the implementer.

## Decision

| Layer | Choice |
|---|---|
| Monorepo | pnpm workspaces + Turborepo |
| Language | TypeScript, `strict` everywhere |
| Web | React 19, Vite, TanStack Router, TanStack Query |
| UI kit | Tailwind CSS v4, shadcn/ui (Radix primitives), lucide-react, TanStack Table, react-hook-form + zod, Tiptap, Monaco |
| Backend | NestJS (Fastify adapter) |
| Contracts | zod schemas (`packages/contracts`) → OpenAPI 3.1 → generated TS client (later Dart/RN client) |
| Database | PostgreSQL 17, Prisma ORM + migrations |
| Auth | Own implementation: argon2id, 15-min JWT access token, rotating refresh token stored hashed in `user_sessions` (httpOnly cookie on web, secure storage on mobile) |
| Jobs / events | Transactional outbox table → BullMQ workers on Redis |
| Realtime | Server-Sent Events (notifications, job progress) |
| Files | S3-compatible object storage (MinIO in dev), presigned short-lived URLs |
| Hardware services | `AiProvider` / `ExecutionProvider` interfaces + HTTP adapters |
| Testing | Vitest, Supertest + Testcontainers (Postgres), Playwright |
| Local infra | Docker Compose: postgres, redis, minio, mailpit |
| Mobile (later) | Recommended: React Native + Expo (shares contracts, client, logic). Alternative: Flutter with a generated Dart client. Decided once the web app is stable. |

## Consequences
- Shared zod contracts mean the web, mobile and backend cannot drift apart silently. A breaking API change fails type-checking.
- A single-page app (no SSR) keeps deployment simple. SEO doesn't matter behind a login.
- The outbox pattern makes notifications reliable: an event is never lost when a transaction commits, and never sent when one rolls back.
- The AI and execution services can be built separately on the hardware track. The backend only knows the interfaces.
- Docker is needed for local development and integration tests.

## Alternatives considered
- **Next.js:** SSR adds complexity with no benefit for an app behind a login. An API-first design also suits mobile better.
- **Django/DRF, Spring:** both capable, but they lose end-to-end type sharing with the web client.
- **Drizzle instead of Prisma:** close. Prisma's migration workflow and its maturity for a large schema won.
- **WebSockets:** not needed for one-way notifications. We can add them later for chat.
