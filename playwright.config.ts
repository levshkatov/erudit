import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;

/**
 * E2E: two real browsers play against each other on a fresh database with an empty dictionary,
 * so every word goes to a vote and tests don't depend on random racks.
 */
export default defineConfig({
  fullyParallel: false,
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  reporter: [['list']],
  testDir: 'tests/e2e',
  timeout: 90_000,
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
  webServer: {
    command: 'rm -f data/e2e.db* && npx prisma migrate deploy && node src/main.ts',
    env: {
      DATABASE_URL: 'file:./data/e2e.db',
      HOST: '127.0.0.1',
      LOG_LEVEL: 'warn',
      NODE_ENV: 'test',
      PORT: String(PORT),
      // Keep the dictionary empty (no auto-import), so every word goes to a vote
      WORDS_FILE: 'data/e2e-no-words.tsv',
    },
    reuseExistingServer: false,
    url: `http://127.0.0.1:${PORT}/api/ping`,
  },
  workers: 1,
});
