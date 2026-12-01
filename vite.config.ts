import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The site is served from the root of https://realfeed.sbs, so base stays '/'.
export default defineConfig({
  base: '/',
  plugins: [react()],
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
});
