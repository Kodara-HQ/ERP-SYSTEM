import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    globalSetup: './tests/globalSetup.ts',
    hookTimeout: 60000,
    testTimeout: 30000,
    // Values here win over website/server/.env, so tests always use the separate test database.
    env: {
      NODE_ENV: 'test',
      DB_HOST: '127.0.0.1',
      DB_PORT: '5433',
      DB_USER: 'bajogo_app',
      DB_PASSWORD: 'Bajogo_Test_Password_1',
      DB_NAME: 'bajogo_website_test',
      JWT_SECRET: 'test-website-secret-must-be-long-enough-32b',
      WEBSITE_PUBLIC_URL: 'https://site.example.test',
      ENQUIRY_NOTIFY_EMAIL: 'inbox@site.example.test',
      BCRYPT_ROUNDS: '4',
      // A copy of the site's index.html, so page tests don't depend on a build.
      WEBSITE_DIST_DIR: './tests/fixtures/site',
    },
  },
});
