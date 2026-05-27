import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      'three': resolve(__dirname, 'src/three-shim.js'),
    },
  },
  build: {
    outDir: 'dist',
  },
});
