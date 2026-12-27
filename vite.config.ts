import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base: the build works at a domain root, in a subfolder (GitHub Pages) or from any static host.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022',
    cssCodeSplit: false,
    chunkSizeWarningLimit: 1200,
    assetsInlineLimit: 2048,
  },
});
