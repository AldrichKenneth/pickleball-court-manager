// ESLint for the client (flat config). Run with `npm run lint`.
import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

export default [
  { ignores: ['dist'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    settings: { react: { version: 'detect' } },
    plugins: { react, 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      // React: components used only in JSX count as "used"; no nested component definitions; keys on lists.
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'off', // the new JSX transform needs no React import
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      'react/jsx-key': 'error',
      'react/no-unstable-nested-components': ['error', { allowAsProps: true }],

      // Hooks: the plugin's own recommended set, which includes the React Compiler rules (static-components, purity,
      // refs, set-state-in-effect, immutability, ...). Those are advisory about future compiler-friendliness.
      ...reactHooks.configs.flat.recommended.rules,
      // Those compiler rules describe patterns that work today (this app does not use the React Compiler): keep them
      // visible as warnings instead of errors. refs: "latest callback" refs written during render; set-state-in-effect:
      // resetting a form when an id changes; incompatible-library: react-hook-form's watch().
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/incompatible-library': 'warn',

      // Fast Refresh: files that export components should export only components (constants are fine).
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],

      // A leading underscore marks "unused on purpose".
      'no-unused-vars': ['warn', { args: 'after-used', varsIgnorePattern: '^_', argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
    },
  },
];
