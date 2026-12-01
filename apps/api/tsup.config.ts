import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts', 'src/worker.ts', 'src/bootstrap.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // Empacota o @mobloc/shared (TS puro) junto com a API.
  noExternal: ['@mobloc/shared'],
});
