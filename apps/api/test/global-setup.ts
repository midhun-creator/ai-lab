import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import pg from 'pg';

/** Creates a fresh test database and applies all migrations once per test run. */
export default async function setup() {
  const url = new URL(
    process.env.TEST_DATABASE_URL ??
      'postgresql://ailab:ailab_dev_password@localhost:5432/ailab_test',
  );
  const dbName = url.pathname.slice(1);
  if (!dbName.endsWith('_test')) throw new Error(`Refusing to reset non-test database "${dbName}"`);

  const admin = new pg.Client({
    connectionString: url.toString().replace(`/${dbName}`, '/postgres'),
  });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${dbName}"`);
  await admin.end();

  // Invoke the Prisma CLI with this Node binary: no npx/.cmd shims, so it behaves the same on Windows.
  const prismaCli = join(
    dirname(createRequire(import.meta.url).resolve('prisma/package.json')),
    'build/index.js',
  );
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url.toString() },
    stdio: 'pipe',
  });
}
