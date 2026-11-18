import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Connection Guide. Tailwind (the game) runs on 5173; this runs beside it on 5175.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5175,
    // Forward /api calls to the Fastify server so the browser only talks to one origin.
    proxy: { '/api': 'http://localhost:3001' },
  },
});
