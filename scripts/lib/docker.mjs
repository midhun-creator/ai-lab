// Shared helpers for backup/restore. Plain Node + the `docker` CLI: no bash, PowerShell,
// or host paths inside containers, so the scripts behave the same on macOS, Windows and Linux.
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const composeFile = join(root, 'infra', 'docker-compose.yml');
/** Small multi-arch image used to read/write volume contents. */
export const TOOL_IMAGE = 'alpine:3.22';

export function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) args[key] = true;
      else args[key] = argv[++i];
    } else args._.push(a);
  }
  return args;
}

export function projectName(args) {
  return args.project || process.env.COMPOSE_PROJECT_NAME || 'ailab';
}

export function compose(project, ...rest) {
  return ['compose', '-f', composeFile, '-p', project, ...rest];
}

/**
 * Runs `docker <args>`. Optional binary-safe stdin from a file and stdout to a file.
 * Resolves with captured stdout text when stdout is not redirected.
 */
export function docker(args, { stdinFile, stdoutFile, quiet } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, {
      stdio: [stdinFile ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    // When writing to a file, wait for it to be fully flushed before resolving.
    let flushed = Promise.resolve();
    if (stdoutFile) {
      const ws = createWriteStream(stdoutFile);
      flushed = new Promise((res, rej) => ws.on('finish', res).on('error', rej));
      child.stdout.pipe(ws);
    } else child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => {
      err += d;
      if (!quiet) process.stderr.write(d);
    });
    if (stdinFile) createReadStream(stdinFile).pipe(child.stdin);
    child.on('error', (e) =>
      reject(
        e.code === 'ENOENT'
          ? new Error(
              'The `docker` command was not found. Install Docker and make sure it is on PATH.',
            )
          : e,
      ),
    );
    child.on('close', (code) => {
      if (code === 0) flushed.then(() => resolve(out.trim()), reject);
      else
        reject(
          new Error(`docker ${args.slice(0, 6).join(' ')} … exited with code ${code}\n${err}`),
        );
    });
  });
}

/** Finds a Compose-managed volume by its logical name (e.g. "storagedata"). */
export async function volumeName(project, logical) {
  const out = await docker(
    [
      'volume',
      'ls',
      '-q',
      '--filter',
      `label=com.docker.compose.project=${project}`,
      '--filter',
      `label=com.docker.compose.volume=${logical}`,
    ],
    { quiet: true },
  );
  return out.split(/\r?\n/).filter(Boolean)[0] ?? null;
}

export function step(msg) {
  console.log(`\n▸ ${msg}`);
}
