import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: {
    port: 5173,
    // The browser talks only to :5173; Vite forwards /api to the Express server.
    // Same origin means no CORS problems and the login cookie just works.
    proxy: { '/api': 'http://localhost:5000' },
  },
});
