import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative paths so the built game can be hosted anywhere
  server: { host: true, port: 5173 },
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
});
