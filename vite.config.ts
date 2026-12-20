import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build works from any sub-path (GitHub Pages, itch.io, Capacitor, Tauri).
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
});
