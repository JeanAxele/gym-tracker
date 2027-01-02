import { test, expect, snap } from '../fixtures';
import { baseUrl } from '../helpers/env';

test('a report token is created, shown once, reads the workouts and can be revoked', async ({ app: page, playwright, context }, testInfo) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const settings = page.getByRole('button', { name: 'Impostazioni' });
  await settings.tap();
  await page.getByRole('button', { name: /^(Crea|Sostituisci) token$/ }).tap();
  const shown = page.getByLabel('Token di export', { exact: true });
  await expect(shown).toHaveText(/^gte_/);
  const token = (await shown.textContent())!.trim();
  await page.getByRole('button', { name: 'Copia token' }).tap();
  await expect(page.getByRole('button', { name: 'Copiato' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(token);
  await snap(page, testInfo, 'export-token');
  const box = (await shown.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(360);

  const report = await playwright.request.newContext({ extraHTTPHeaders: { Authorization: `Bearer ${token}` } });
  const read = () => report.get(new URL('/api/export/workouts', baseUrl()).href);
  expect((await read()).status()).toBe(200);

  // Reopened: the token is gone from the screen, only its state is left.
  await page.getByRole('button', { name: 'Chiudi', exact: true }).tap();
  await settings.tap();
  await expect(page.getByRole('button', { name: 'Sostituisci token' })).toBeVisible();
  await expect(shown).toHaveCount(0);

  await page.getByRole('button', { name: 'Revoca token' }).tap();
  await expect(page.getByRole('button', { name: 'Crea token' })).toBeVisible();
  expect((await read()).status()).toBe(401);
  await report.dispose();
});
