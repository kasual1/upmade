import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  plugins: [svelte({ configFile: false })],
  // The tests run in Node.js, where Svelte takes its code for servers otherwise.
  resolve: mode === 'test' ? { conditions: ['browser'] } : {},
}));
