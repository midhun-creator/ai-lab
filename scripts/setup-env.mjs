#!/usr/bin/env node
// Creates local env files from their examples. Cross-platform (no cp/openssl needed).
// Never overwrites an existing file.  Usage: pnpm setup:env
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function ensure(relExample, relTarget, transform) {
  const example = join(root, relExample);
  const target = join(root, relTarget);
  if (existsSync(target)) {
    console.log(`✓ ${relTarget} already exists (left unchanged)`);
    return;
  }
  if (transform) writeFileSync(target, transform(readFileSync(example, 'utf8')));
  else copyFileSync(example, target);
  console.log(`+ created ${relTarget}`);
}

ensure('infra/.env.example', 'infra/.env');
ensure('apps/api/.env.example', 'apps/api/.env', (text) =>
  text.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${randomBytes(48).toString('base64url')}`),
);
