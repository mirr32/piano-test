import { defineConfig } from 'oxfmt';

export default defineConfig({
  printWidth: 120,
  singleQuote: true,
  ignorePatterns: ['pnpm-lock.yaml', 'dist/**', 'node_modules/**'],
});
