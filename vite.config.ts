import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import inject from '@rollup/plugin-inject';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const require = createRequire(import.meta.url);
const excelGlobals = fileURLToPath(new URL('./src/utils/excelBrowserGlobals.mjs', import.meta.url));
const excelUnsupported = fileURLToPath(new URL('./src/utils/excelBrowserUnsupported.mjs', import.meta.url));

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // Bundle the in-memory Excel client with the specific browser shims it uses.
  resolve: {
    alias: [
      { find: /^exceljs$/, replacement: require.resolve('exceljs/lib/exceljs.bare.js') },
      { find: /^(?:node:)?(?:fs|crypto)$/, replacement: excelUnsupported },
      { find: /^buffer$/, replacement: require.resolve('buffer/') },
      { find: /^events$/, replacement: require.resolve('events/') },
      { find: /^process$/, replacement: require.resolve('process/browser') },
      { find: /^stream$/, replacement: require.resolve('stream-browserify') },
      { find: /^string_decoder$/, replacement: require.resolve('string_decoder/') },
      { find: /^util$/, replacement: require.resolve('util/') },
    ],
  },
  optimizeDeps: { esbuildOptions: { inject: [excelGlobals] } },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${loadEnv(mode, process.cwd(), 'PORT').PORT || '3001'}`,
        configure: (proxy) => {
          proxy.on('proxyReq', (outgoing, request) => {
            outgoing.setHeader('X-Forwarded-For', request.socket.remoteAddress || '127.0.0.1');
            outgoing.setHeader('X-Forwarded-Host', request.headers.host || '127.0.0.1');
            outgoing.setHeader('X-Forwarded-Proto', 'http');
            outgoing.removeHeader('Forwarded');
          });
        },
      },
    },
  },
  build: {
    rollupOptions: {
      plugins: [inject({ include: /node_modules/, modules: {
        Buffer: [excelGlobals, 'Buffer'],
        process: [excelGlobals, 'process'],
      } })],
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'zustand'],
          'vendor-ui': ['framer-motion', 'lucide-react'],
          'vendor-zip': ['jszip'],
          'vendor-excel': ['exceljs', 'file-saver'],
        },
      },
    },
  },
}));
