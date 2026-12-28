import type { Page } from '@playwright/test';
import { test, expect, snap } from '../fixtures';
import { goOffline } from '../helpers/app';
import { credentials, testName } from '../helpers/env';
import { installFakeVoice, say, spoken } from '../helpers/voice';

test.use({ language: null, locale: 'it-IT' }); // a new user with an Italian phone

async function signIn(page: Page) {
  const { email, password } = credentials();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).tap();
  await page.waitForURL(/\/home$/);
  await expect(page.locator('aside [role="status"]')).toHaveCount(0, { timeout: 20_000 });
}

const settings = (page: Page) => page.getByRole('button', { name: /^(Settings|Impostazioni)$/ });

test('English by default; Italian can be chosen before signing in', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByLabel('Language').selectOption('it');
  await expect(page.getByRole('heading', { name: 'Bentornato' })).toBeVisible();
  await page.getByRole('button', { name: 'Accedi' }).tap();
  await expect(page.getByText('L’email è obbligatoria')).toBeVisible(); // form rules too
});

test('changing language in the middle of a workout loses nothing, offline too', async ({ page, api, context }, testInfo) => {
  void api;
  await page.goto('/login');
  await signIn(page);
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'New workout' }).tap();
  await page.getByLabel('Workout name', { exact: true }).fill(testName('Language'));
  await page.getByRole('button', { name: 'Start workout' }).tap();
  await page.getByRole('button', { name: 'Add exercise' }).tap();
  await page.getByLabel('Search exercises').fill('panca'); // Italian words still find it
  await page.getByRole('button', { name: /^Bench Press/ }).tap();
  await page.getByLabel('Set 1 reps').fill('10');
  await page.getByLabel('Set 1 reps').blur();
  await expect(page.getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('aside [role="status"]')).toHaveCount(0, { timeout: 20_000 });

  await goOffline(context, page);
  await settings(page).tap();
  await snap(page, testInfo, 'settings');
  const box = (await page.getByLabel('App language').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  await page.getByLabel('App language').selectOption('it');

  await expect(page.getByRole('button', { name: 'Togli Panca piana' })).toBeVisible();
  await expect(page.getByLabel('Serie 1 ripetizioni')).toHaveValue('10');
  await expect(page.getByRole('button', { name: 'Fine allenamento' })).toBeVisible();
});

test('the voice keeps its own language', async ({ page, api }) => {
  void api;
  await installFakeVoice(page);
  await page.goto('/login');
  await signIn(page);
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'New workout' }).tap();
  await page.getByLabel('Workout name', { exact: true }).fill(testName('Voice language'));
  await page.getByRole('button', { name: 'Start workout' }).tap();
  const heard = (text: string) => expect.poll(async () => (await spoken(page)).join(' ')).toContain(text);
  const voiceMode = page.getByRole('button', { name: 'Voice mode' });
  await expect(voiceMode).toBeEnabled({ timeout: 20_000 });

  // English app, Italian phone: Italian voice, and the panel says what to say.
  await voiceMode.tap();
  await heard('Modalità vocale attiva');
  await say(page, 'panca piana 2 serie da 10 a 60 kg');
  await heard('Panca piana: 2 serie');
  await expect(page.getByText('set 0/2, say fine serie')).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).tap();

  await settings(page).tap();
  await page.getByLabel('Voice language').selectOption('en-US');
  await expect(voiceMode).toBeEnabled({ timeout: 20_000 });
  await voiceMode.tap();
  await heard('Voice mode on');
  await say(page, 'back squat 2 sets of 5 at 100 kg');
  await heard('Back Squat: 2 sets');
  await say(page, 'set done');
  await heard('Set 1 of 2 logged');
});
