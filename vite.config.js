import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: { studio: 'index.html', photo: 'photo.html' },
    },
  },
});
