// ESLint for the server (flat config). Run with `npm run lint`; `npm run lint:fix` applies the safe automatic fixes.
import js from '@eslint/js';
import globals from 'globals';

export default [
  // Never lint installed packages or build/test output.
  { ignores: ['node_modules/**', 'coverage/**', 'dist/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node,
    },
    rules: {
      // A leading underscore marks "required by the signature but unused" (_req, _next, ...).
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
    },
  },
];
