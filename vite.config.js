import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';

const pages = ['index.html', 'duel-demo.html', 'pieces.html', 'beasts.html'].filter((page) => existsSync(page));

export default defineConfig({
  build: { rollupOptions: { input: pages } },
  // Some fight tests step through whole scenes and pass 5 s on a busy machine.
  test: { testTimeout: 30000 },
});
