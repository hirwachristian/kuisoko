import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  server: {
    port: 3000,
    host: '0.0.0.0',
  },
  // `vite preview` (used as the production start command on Railway) rejects unrecognized
  // Host headers by default - the deployed domain isn't known ahead of time, so allow any.
  preview: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Core framework libs change far less often than the app's own code (most deploys are a
        // feature/fix in a page or component, not a React upgrade) - splitting them into their own
        // chunk means a returning visitor's browser can keep serving this one from cache across
        // most deploys, instead of re-downloading it bundled in with whatever page code changed.
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          motion: ['motion'],
        },
      },
    },
  },
});
