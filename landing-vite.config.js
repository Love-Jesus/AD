import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  root: '.', // Use current directory as root
  build: {
    outDir: 'landing-dist', // Output to landing-dist instead of dist
    rollupOptions: {
      input: {
        main: './landing-index.html', // HTML template as entry point
      },
    },
  },
  // Copy public assets
  publicDir: 'public',
});
