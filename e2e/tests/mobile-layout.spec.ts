import { test, expect, snap } from '../fixtures';
import { addExercise, login, startWorkout, waitForSyncIdle } from '../helpers/app';
import { testName } from '../helpers/env';

async function expectNoHorizontalScroll(page: import('@playwright/test').Page, where: string) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.scrollWidth, `${where}: horizontal overflow`).toBeLessThanOrEqual(overflow.clientWidth);
}

test.describe('Galaxy S21 layout (360x800)', () => {
  test('device emulation is applied', async ({ page }) => {
    await page.goto('/login');
    expect(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio, 'ontouchstart' in window])).toEqual([360, 800, 3, true]);
    expect(await page.evaluate(() => navigator.userAgent)).toMatch(/Android.*Chrome.*Mobile/);
  });

  test('login page fits the screen', async ({ page }, testInfo) => {
    await page.goto('/login');
    await expect(page.getByRole('button', { name: 'Accedi' })).toBeVisible();
    await expectNoHorizontalScroll(page, 'login');
    await snap(page, testInfo, 'login-360');
  });

  test('main screens fit the screen and the bottom nav stays reachable', async ({ app: page }, testInfo) => {
    await waitForSyncIdle(page);
    const nav = page.getByRole('navigation', { name: 'Menu principale' });
    await expect(nav).toBeVisible();
    await expectNoHorizontalScroll(page, 'home');

    await nav.getByRole('link', { name: 'Schede' }).tap();
    await expect(page.getByRole('heading', { name: 'Schede', level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page, 'templates');

    await startWorkout(page, testName('Layout'));
    await addExercise(page, 'Panca piana');
    await addExercise(page, 'Squat');
    await expectNoHorizontalScroll(page, 'workout editor');
    const box = await page.getByLabel('Serie 1 peso (kg)').first().boundingBox();
    expect(box!.x + box!.width, 'weight input inside viewport').toBeLessThanOrEqual(360);
    await page.getByRole('button', { name: 'Fine allenamento' }).scrollIntoViewIfNeeded();
    await snap(page, testInfo, 'editor-360');
  });

  test('long names never push the buttons off the screen', async ({ page, api }) => {
    await page.route('**/api/auth/me', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.data.email = 'averyveryverylongnameandsurname1990@example.com';
      await route.fulfill({ response, json: body });
    });
    await login(page);
    await waitForSyncIdle(page);
    const name = `${testName('Long')} ${'x'.repeat(60)}`;
    await startWorkout(page, name);
    // An overflowing page makes the mobile viewport wider than the screen.
    const width = () => page.evaluate(() => Math.max(innerWidth, document.documentElement.scrollWidth));
    await page.getByRole('button', { name: 'Fine allenamento' }).tap();
    await page.getByRole('button', { name: 'Chiudi lo stesso' }).tap();
    await expect(page.getByRole('heading', { name })).toBeVisible();
    expect(await width(), 'detail').toBe(360);
    await waitForSyncIdle(page);
    await page.getByRole('button', { name: 'Torna alla Home' }).tap();
    await expect(page.getByText(name)).toBeVisible();
    expect(await width(), 'home').toBe(360);
    const box = await page.getByRole('link', { name: 'Nuovo allenamento' }).first().boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);
    void api;
  });
});
