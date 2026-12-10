import { defineConfig } from 'vite';
import { resolve } from 'path';
// base './' so the static build works from any folder (GitHub Pages, a USB stick, etc.)
export default defineConfig({
  base: './',
  server: { port: 5173, proxy: { '/ws': { target: 'ws://localhost:8787', ws: true } } },
  build: {
    outDir: process.env.OUT_DIR || 'dist-local', emptyOutDir: true, chunkSizeWarningLimit: 2000,
    rolldownOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), preview: resolve(import.meta.dirname, 'preview.html') } },
  },
});
