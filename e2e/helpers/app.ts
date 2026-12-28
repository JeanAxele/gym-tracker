import { expect, type BrowserContext, type Page } from '@playwright/test';
import { credentials } from './env';

/** The sync/offline strip rendered by SyncStatus (hidden when everything is synced). */
export const syncStatus = (page: Page) => page.locator('aside [role="status"]');

export async function login(page: Page, creds = credentials()): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(creds.email);
  await page.getByLabel('Password', { exact: true }).fill(creds.password);
  await page.getByRole('button', { name: 'Accedi' }).tap();
  await expect(page).toHaveURL(/\/home$/);
}

/** Wait until the offline provisioning/sync strip is gone: safe point to cut the network. */
export async function waitForSyncIdle(page: Page, timeout = 30_000): Promise<void> {
  await expect(syncStatus(page)).toHaveCount(0, { timeout });
}

export async function startWorkout(page: Page, name: string): Promise<void> {
  await page.getByRole('navigation', { name: 'Menu principale' }).getByRole('link', { name: 'Nuovo allenamento' }).tap();
  await expect(page.getByRole('heading', { name: 'Nuovo allenamento' })).toBeVisible();
  await page.getByLabel('Nome allenamento', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Inizia allenamento' }).tap();
  await expect(page).toHaveURL(/\/workouts\/-?\d+\/edit$/);
  await expect(page.getByLabel('Nome allenamento', { exact: true })).toHaveValue(name);
}

export async function addExercise(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Aggiungi esercizio' }).tap();
  await page.getByLabel('Cerca esercizi').fill(name);
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).first().tap();
  await expect(page.getByRole('button', { name: `Togli ${name}` })).toBeVisible();
}

/** Fill reps/weight of the (1-based) set row and blur so the app commits it. */
export async function fillSet(
  page: Page,
  setNumber: number,
  { reps, weight }: { reps: number; weight: number },
  scope: ReturnType<Page['locator']> | Page = page,
): Promise<void> {
  const repsInput = scope.getByLabel(`Serie ${setNumber} ripetizioni`);
  const weightInput = scope.getByLabel(`Serie ${setNumber} peso (kg)`);
  await repsInput.fill(String(reps));
  await weightInput.fill(String(weight));
  await weightInput.blur();
  await expect(repsInput).toHaveValue(String(reps));
  await expect(weightInput).toHaveValue(String(weight));
}

export async function goOffline(context: BrowserContext, page: Page): Promise<void> {
  await context.setOffline(true);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
}

export async function goOnline(context: BrowserContext, page: Page): Promise<void> {
  await context.setOffline(false);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
}

/** A card for one exercise in the editor (the card is the closest block around its remove button). */
export function exerciseCard(page: Page, exerciseName: string) {
  return page
    .locator('div.rounded-2xl.border')
    .filter({ has: page.getByRole('button', { name: `Togli ${exerciseName}` }) });
}
