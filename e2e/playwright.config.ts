import { defineConfig } from '@playwright/test';
import { baseUrl } from './helpers/env';

// Galaxy S21: 360x800 CSS px, DPR 3, Android Chrome, touch. Playwright ships no S21 preset.
const GALAXY_S21 = {
  viewport: { width: 360, height: 800 },
  screen: { width: 360, height: 800 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) ' +
    'Chrome/131.0.0.0 Mobile Safari/537.36',
} as const;

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  globalSetup: './global-setup.ts',
  // One shared test account: run serially so tests never see each other's data.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['junit', { outputFile: 'test-results/junit.xml' }],
  ],
  use: {
    ...GALAXY_S21,
    baseURL: baseUrl(),
    browserName: 'chromium',
    locale: 'en-US',
    timezoneId: 'Europe/Rome',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    // Always record everything, pass or fail.
    video: { mode: 'on', size: { width: 360, height: 800 } },
    screenshot: 'on',
    trace: 'on',
  },
  projects: [{ name: 'galaxy-s21' }],
});
