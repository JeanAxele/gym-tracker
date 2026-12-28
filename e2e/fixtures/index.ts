import { test as base, expect } from '@playwright/test';
import { ApiClient } from '../helpers/api';
import { login } from '../helpers/app';

interface Fixtures {
  /** App language. Most tests run in Italian; `null` leaves the default a new user gets. */
  language: 'en' | 'it' | null;
  /** REST client authenticated as the test user (verification + cleanup). */
  api: ApiClient;
  /** A page already logged in as the test user. */
  app: import('@playwright/test').Page;
}

export const test = base.extend<Fixtures>({
  language: ['it', { option: true }],
  page: async ({ page, language }, use) => {
    if (language) {
      await page.addInitScript((id) => {
        if (!localStorage.getItem('gym.language')) localStorage.setItem('gym.language', id);
      }, language);
    }
    await use(page);
  },
  api: async ({ playwright }, use) => {
    const ctx = await playwright.request.newContext();
    const api = await new ApiClient(ctx).login();
    await use(api);
    // Always remove what the test created, pass or fail (E2E-prefixed records only).
    await api.cleanup().catch(() => undefined);
    await ctx.dispose();
  },
  app: async ({ page, api }, use) => {
    void api; // ensures cleanup runs after the page is done
    await login(page);
    await use(page);
  },
});

export { expect };

/** Screenshot attached to the report, named after the scenario step. */
export async function snap(
  page: import('@playwright/test').Page,
  testInfo: import('@playwright/test').TestInfo,
  name: string,
): Promise<void> {
  await testInfo.attach(name, {
    body: await page.screenshot({ fullPage: false }),
    contentType: 'image/png',
  });
}
