import { defineConfig } from 'oxlint';

export default defineConfig({
  categories: {
    correctness: 'error',
    suspicious: 'warn',
    perf: 'warn',
    // style は実測1016件・nursery は36件のため当面 off とし、ルール単位で段階導入する
    style: 'off',
    nursery: 'off',
    pedantic: 'off',
    restriction: 'off',
  },
});
