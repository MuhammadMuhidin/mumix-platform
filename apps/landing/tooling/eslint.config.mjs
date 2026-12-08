import js from '@eslint/js';
import globals from 'globals';
import astro from 'eslint-plugin-astro';
import * as astroParser from 'astro-eslint-parser';
import tsParser from '@typescript-eslint/parser';

export default [
  { ignores: ['**/node_modules/**', 'dist/**', '.astro/**'] },
  {
    ...js.configs.recommended,
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  {
    files: ['src/**/*.astro'],
    languageOptions: {
      parser: astroParser,
      parserOptions: { parser: tsParser, extraFileExtensions: ['.astro'] },
      globals: { ...globals.browser, ...globals.node, Astro: 'readonly' },
    },
    plugins: { astro },
    rules: {
      'astro/no-conflict-set-directives': 'error',
      'astro/no-unused-define-vars-in-style': 'error',
      'astro/no-unused-css-selector': 'error',
      'astro/no-set-html-directive': 'error',
      'astro/no-unsafe-inline-scripts': 'error',
      'no-debugger': 'error',
      'no-duplicate-imports': 'error',
      'no-unreachable': 'error',
    },
  },
];
