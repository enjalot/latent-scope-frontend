import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import wasm from 'vite-plugin-wasm';
import topLevelAwait from 'vite-plugin-top-level-await';
import moonshineIconsPlugin from './vite-plugin-moonshine-icons.js';
import moonshineLayoutsPlugin from './vite-plugin-moonshine-layouts.js';

export default defineConfig(({ mode }) => ({
  base: '/',
  plugins: [
    react(),
    wasm(),
    topLevelAwait(),
    moonshineIconsPlugin(),
    moonshineLayoutsPlugin(),
  ],
  build: {
    outDir: `dist/${mode}`,
  },
}));
