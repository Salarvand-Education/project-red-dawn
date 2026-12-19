import { defineConfig } from 'vite';

// Relative base keeps the built /dist bundle portable for Capacitor (Android)
// and Tauri (Windows) without any path rewrites.
export default defineConfig({
  base: './',
  server: {
    host: '0.0.0.0',
    port: 3005,
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 3005,
    strictPort: true,
  },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
  },
});
