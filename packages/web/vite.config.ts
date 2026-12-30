import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `npm run dev:sandbox` sets these so a sandbox can run next to the real app.
const API_PORT = process.env.PORT ?? '3001';
const WEB_PORT = Number(process.env.WEB_PORT ?? 5173);

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: WEB_PORT,
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${API_PORT}` },
  },
});
