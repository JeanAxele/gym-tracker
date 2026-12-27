import { request } from '@playwright/test';
import { ApiClient } from './helpers/api';
import { baseUrl, credentials } from './helpers/env';

/**
 * Fails fast with a clear message when credentials are missing/wrong,
 * and removes leftovers of previous crashed runs (E2E-prefixed records only).
 */
export default async function globalSetup(): Promise<void> {
  credentials();
  const ctx = await request.newContext();
  try {
    const api = await new ApiClient(ctx).login().catch((err: Error) => {
      throw new Error(`E2E login failed against ${baseUrl()}: ${err.message}`);
    });
    const removed = await api.cleanup();
    console.log(`[e2e] ${baseUrl()} - cleaned ${removed.workouts} workouts, ${removed.templates} templates`);
  } finally {
    await ctx.dispose();
  }
}
