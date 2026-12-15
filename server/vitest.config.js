import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Database tests need a downloaded MongoDB binary, so they run separately (npm run test:db).
    exclude: ['**/node_modules/**', 'tests/**/*.db.test.js'],
  },
});
