import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    strictPort: false,
    watch: {
      awaitWriteFinish: {
        stabilityThreshold: 400,
        pollInterval: 100,
      },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
