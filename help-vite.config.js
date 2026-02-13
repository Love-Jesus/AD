import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  root: '.',
  build: {
    outDir: 'help-dist',
    rollupOptions: {
      input: {
        main: './help-index.html'
      }
    }
  },
  // Keep help-dist clean; help app doesn't need the main public folder.
  publicDir: false
});
