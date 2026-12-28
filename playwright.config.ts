import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  timeout: 20_000,
  use: {
    actionTimeout: 5_000,
    baseURL: 'http://localhost:4173/itsukaeta/',
    // 日本以外の時間帯で動かし、日付がずれないことも確かめる
    timezoneId: 'America/Los_Angeles',
    locale: 'ja-JP',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Pixel 7'] } },
    ...(process.env.CI ? [{ name: 'webkit', use: { ...devices['iPhone 15'] } }] : []),
  ],
  webServer: { command: 'npm run preview', url: 'http://localhost:4173/itsukaeta/', reuseExistingServer: !process.env.CI },
});
