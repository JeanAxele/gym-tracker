import { test, expect, snap } from '../fixtures';
import { login } from '../helpers/app';
import { credentials } from '../helpers/env';

test.describe('authentication', () => {
  test('wrong password is rejected and the user stays on the login page', async ({ page }, testInfo) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(credentials().email);
    await page.getByLabel('Password', { exact: true }).fill('definitely-not-the-password');
    await page.getByRole('button', { name: 'Accedi' }).tap();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    await snap(page, testInfo, 'login-rejected');
  });

  test('empty form shows validation errors without calling the server', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Accedi' }).tap();
    await expect(page.getByText('L’email è obbligatoria')).toBeVisible();
    await expect(page.getByText('La password è obbligatoria')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('password visibility toggle works', async ({ page }) => {
    await page.goto('/login');
    const password = page.getByLabel('Password', { exact: true });
    await password.fill('secret-value');
    await expect(password).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Mostra password' }).tap();
    await expect(password).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Nascondi password' }).tap();
    await expect(password).toHaveAttribute('type', 'password');
  });

  test('protected pages redirect anonymous visitors to login', async ({ page }) => {
    for (const path of ['/home', '/workouts/new', '/templates']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
    }
  });

  test('login, session survives a reload, logout returns to login', async ({ page }, testInfo) => {
    await login(page);
    await expect(page.getByRole('navigation', { name: 'Menu principale' })).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/home$/);
    await snap(page, testInfo, 'home-after-reload');

    await page.getByRole('button', { name: 'Esci' }).tap();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/home');
    await expect(page).toHaveURL(/\/login$/);
  });
});
