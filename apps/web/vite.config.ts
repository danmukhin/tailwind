import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Tailwind runs through PostCSS (see postcss.config.js + tailwind.config.js).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Friends can reach your running app through a Cloudflare quick tunnel (see README).
    allowedHosts: ['.trycloudflare.com'],
    // Forward /api calls to the Fastify server so the browser only talks to one origin.
    proxy: { '/api': 'http://localhost:3001' },
  },
});
