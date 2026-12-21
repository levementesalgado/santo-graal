import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tsParser from '@typescript-eslint/parser';

const shared = {
  languageOptions: {
    ecmaVersion: 2020,
    globals: globals.browser,
    parserOptions: {
      ecmaVersion: 'latest',
      ecmaFeatures: { jsx: true },
      sourceType: 'module',
    },
  },
  plugins: {
    'react-hooks': reactHooks,
    'react-refresh': reactRefresh,
  },
  rules: {
    ...reactHooks.configs.recommended.rules,
    'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
  },
};

export default [
  { ignores: ['dist', 'assets', 'examples', 'uploaded_files'] },
  {
    ...shared,
    files: ['**/*.{js,jsx}'],
  },
  {
    ...shared,
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ...shared.languageOptions,
      parser: tsParser,
    },
  },
];
