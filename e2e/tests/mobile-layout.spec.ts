import { test, expect, snap } from '../fixtures';
import { addExercise, startWorkout, waitForSyncIdle } from '../helpers/app';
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
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
    await expectNoHorizontalScroll(page, 'login');
    await snap(page, testInfo, 'login-360');
  });

  test('main screens fit the screen and the bottom nav stays reachable', async ({ app: page }, testInfo) => {
    await waitForSyncIdle(page);
    const nav = page.getByRole('navigation', { name: 'Primary' });
    await expect(nav).toBeVisible();
    await expectNoHorizontalScroll(page, 'home');

    await nav.getByRole('link', { name: 'Templates' }).tap();
    await expect(page.getByRole('heading', { name: 'Templates', level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page, 'templates');

    await startWorkout(page, testName('Layout'));
    await addExercise(page, 'Bench Press');
    await addExercise(page, 'Back Squat');
    await expectNoHorizontalScroll(page, 'workout editor');
    const box = await page.getByLabel('Set 1 weight (kg)').first().boundingBox();
    expect(box!.x + box!.width, 'weight input inside viewport').toBeLessThanOrEqual(360);
    await page.getByRole('button', { name: 'Finish Workout' }).scrollIntoViewIfNeeded();
    await snap(page, testInfo, 'editor-360');
  });
});
