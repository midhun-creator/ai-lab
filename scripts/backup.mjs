#!/usr/bin/env node
/**
 * Backs up the PostgreSQL database and the object-storage volume.
 *
 *   pnpm backup                         → backups/<timestamp>/
 *   pnpm backup -- --out D:\ailab-bkp   → a folder of your choice
 *   pnpm backup -- --project ailab      → a different Compose project
 *
 * Output: database.dump (pg_dump custom format), storage.tar.gz, manifest.json.
 * The database is dumped online (consistent snapshot). Storage is paused for a few
 * seconds while its volume is archived, so no object is half-written.
 * Redis is not backed up: it only holds caches and short-lived job state.
 */
import { createHash } from 'node:crypto';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import {
  compose,
  docker,
  parseArgs,
  projectName,
  root,
  step,
  TOOL_IMAGE,
  volumeName,
} from './lib/docker.mjs';

const args = parseArgs(process.argv.slice(2));
const project = projectName(args);
const stamp = new Date().toISOString().replace(/[:.]/g, '-').replace('Z', '');
const outDir = resolve(args.out ? String(args.out) : join(root, 'backups', stamp));

function sha256(file) {
  return new Promise((res, rej) => {
    const h = createHash('sha256');
    createReadStream(file)
      .on('data', (d) => h.update(d))
      .on('end', () => res(h.digest('hex')))
      .on('error', rej);
  });
}

async function main() {
  const running = (
    await docker(compose(project, 'ps', '--status', 'running', '--services'), { quiet: true })
  )
    .split(/\r?\n/)
    .filter(Boolean);
  for (const svc of ['postgres', 'storage']) {
    if (!running.includes(svc))
      throw new Error(`Service "${svc}" is not running. Start it with: pnpm infra:up`);
  }
  const storageVolume = await volumeName(project, 'storagedata');
  if (!storageVolume) throw new Error(`No storage volume found for project "${project}".`);

  if (existsSync(outDir) && readdirSync(outDir).length) throw new Error(`${outDir} is not empty.`);
  mkdirSync(outDir, { recursive: true });
  const dbFile = join(outDir, 'database.dump');
  const storageFile = join(outDir, 'storage.tar.gz');

  step('Dumping PostgreSQL');
  await docker(
    compose(
      project,
      'exec',
      '-T',
      'postgres',
      'sh',
      '-c',
      'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-privileges',
    ),
    { stdoutFile: dbFile },
  );
  const pgVersion = await docker(
    compose(project, 'exec', '-T', 'postgres', 'postgres', '--version'),
    { quiet: true },
  );

  step('Archiving object storage (storage paused briefly)');
  await docker(compose(project, 'stop', 'storage'), { quiet: true });
  try {
    await docker(
      [
        'run',
        '--rm',
        '-v',
        `${storageVolume}:/data:ro`,
        TOOL_IMAGE,
        'tar',
        '-czf',
        '-',
        '-C',
        '/data',
        '.',
      ],
      {
        stdoutFile: storageFile,
      },
    );
  } finally {
    await docker(compose(project, 'start', 'storage'), { quiet: true });
  }

  const migrationsDir = join(root, 'apps', 'api', 'prisma', 'migrations');
  const migrations = readdirSync(migrationsDir)
    .filter((d) => statSync(join(migrationsDir, d)).isDirectory())
    .sort();

  const manifest = {
    format: 1,
    createdAt: new Date().toISOString(),
    project,
    postgres: pgVersion,
    latestMigration: migrations.at(-1) ?? null,
    files: {
      'database.dump': { bytes: statSync(dbFile).size, sha256: await sha256(dbFile) },
      'storage.tar.gz': { bytes: statSync(storageFile).size, sha256: await sha256(storageFile) },
    },
  };
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  const mb = (n) => (n / 1024 / 1024).toFixed(2);
  console.log(`\n✓ Backup complete: ${outDir}`);
  console.log(`  database.dump   ${mb(manifest.files['database.dump'].bytes)} MB`);
  console.log(`  storage.tar.gz  ${mb(manifest.files['storage.tar.gz'].bytes)} MB`);
  console.log(`  latest migration: ${manifest.latestMigration}`);
}

main().catch((e) => {
  console.error(`\n✗ Backup failed: ${e.message}`);
  process.exit(1);
});
