import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Load e2e/.env for local runs (Node >= 20.12). CI passes real env vars instead.
try {
  const file = resolve(process.cwd(), '.env');
  if (existsSync(file)) process.loadEnvFile(file);
} catch {
  /* optional */
}

export const DEFAULT_BASE_URL = 'https://gymtracker.alwaysdata.net';

export function baseUrl(): string {
  return (process.env.E2E_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

/** Credentials of the dedicated test user. Fails loudly, there is no fallback account. */
export function credentials(): { email: string; password: string } {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) {
    throw new Error(
      'E2E_EMAIL and E2E_PASSWORD must be set (dedicated test account, never a real one). ' +
        'Copy e2e/.env.example to e2e/.env or export them in the shell / GitHub secrets.',
    );
  }
  return { email, password };
}

/** Every record the suite creates carries this prefix so cleanup never touches other data. */
export const TEST_PREFIX = 'E2E';

/** Unique, readable name for a record created by a test. */
export function testName(label: string): string {
  const stamp = Date.now().toString(36).slice(-5);
  const rand = Math.random().toString(36).slice(2, 5);
  return `${TEST_PREFIX} ${label} ${stamp}${rand}`;
}
