import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';

const pages = ['index.html', 'fight-demo.html', 'duel-demo.html', 'pieces.html', 'beasts.html'].filter((page) => existsSync(page));

export default defineConfig({
  build: { rollupOptions: { input: pages } },
});
