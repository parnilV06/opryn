/**
 * Loaded before the test files so `src/config/env.ts` validates cleanly.
 * Some shells export `PORT=0`, which the env schema rejects.
 */
if (!process.env.PORT || Number(process.env.PORT) < 1) {
  process.env.PORT = '3000';
}
