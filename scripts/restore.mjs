#!/usr/bin/env node
/**
 * Restores a backup made by `pnpm backup` into this machine's environment.
 *
 *   pnpm restore -- backups/2026-12-08T14-00-00-000          (shows the plan, changes nothing)
 *   pnpm restore -- backups/2026-12-08T14-00-00-000 --yes    (performs the restore)
 *
 * REPLACES the current database contents and all stored files of the Compose project.
 * Steps: verify checksums → start postgres + storage → pg_restore in one transaction
 * → replace the storage volume contents → restart storage.
 * Afterwards run `pnpm db:deploy` to apply any migrations newer than the backup.
 */
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  compose,
  docker,
  parseArgs,
  projectName,
  step,
  TOOL_IMAGE,
  volumeName,
} from './lib/docker.mjs';

const args = parseArgs(process.argv.slice(2));
const project = projectName(args);
const dir = args._[0] ? resolve(String(args._[0])) : null;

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
  if (!dir) throw new Error('Usage: pnpm restore -- <backup-folder> [--yes] [--project name]');
  const manifestPath = join(dir, 'manifest.json');
  if (!existsSync(manifestPath))
    throw new Error(`${manifestPath} not found. Is this a backup folder?`);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const dbFile = join(dir, 'database.dump');
  const storageFile = join(dir, 'storage.tar.gz');

  step('Verifying backup files');
  for (const [name, meta] of Object.entries(manifest.files)) {
    const file = join(dir, name);
    if (!existsSync(file)) throw new Error(`Missing ${name}`);
    if ((await sha256(file)) !== meta.sha256)
      throw new Error(`Checksum mismatch for ${name}: the file is damaged.`);
  }
  console.log(
    `  backup from ${manifest.createdAt} (project "${manifest.project}", ${manifest.postgres})`,
  );
  console.log(`  latest migration in backup: ${manifest.latestMigration}`);

  if (!args.yes) {
    console.log(`\nThis will REPLACE all data in Compose project "${project}":`);
    console.log('  • every table in the PostgreSQL database');
    console.log('  • every object in the storage volume');
    console.log('\nRe-run with --yes to continue.');
    process.exit(2);
  }

  step('Starting postgres and storage');
  await docker(compose(project, 'up', '-d', '--wait', 'postgres', 'storage'), { quiet: true });
  const storageVolume = await volumeName(project, 'storagedata');
  if (!storageVolume) throw new Error(`No storage volume found for project "${project}".`);

  step('Restoring PostgreSQL (single transaction: all or nothing)');
  await docker(
    compose(
      project,
      'exec',
      '-T',
      'postgres',
      'sh',
      '-c',
      'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --no-privileges --single-transaction --exit-on-error',
    ),
    { stdinFile: dbFile },
  );

  step('Restoring object storage');
  await docker(compose(project, 'stop', 'storage'), { quiet: true });
  try {
    await docker(
      [
        'run',
        '--rm',
        '-i',
        '-v',
        `${storageVolume}:/data`,
        TOOL_IMAGE,
        'sh',
        '-c',
        'find /data -mindepth 1 -delete && tar -xzpf - -C /data',
      ],
      { stdinFile: storageFile },
    );
  } finally {
    await docker(compose(project, 'up', '-d', '--wait', 'storage'), { quiet: true });
  }

  console.log(`\n✓ Restore complete into project "${project}".`);
  console.log('  Next: pnpm db:deploy   (applies any migrations newer than the backup)');
}

main().catch((e) => {
  console.error(`\n✗ Restore failed: ${e.message}`);
  process.exit(1);
});
