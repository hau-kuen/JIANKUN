import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { studioApiPlugin } from './src/server/studioApiPlugin.js';

export default defineConfig({
  root: resolve(__dirname, 'studio-app'),
  base: './',
  plugins: [studioApiPlugin(__dirname)],
  resolve: {
    alias: {
      '@studio3d': resolve(__dirname, 'src/studio3d'),
      '@director': resolve(__dirname, 'src/director'),
      '@pipeline': resolve(__dirname, 'src/pipeline'),
      '@types-core': resolve(__dirname, 'src/types'),
    },
  },
  build: {
    outDir: resolve(__dirname, 'dist-studio'),
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    port: 5173,
    open: false,
  },
});
