import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    // host: true rende il gioco raggiungibile anche dagli altri PC della LAN.
    host: true,
    port: 5173,
  },
  build: {
    // Rapier include il suo WebAssembly nel bundle: è normale che sia grande.
    chunkSizeWarningLimit: 6000,
    rollupOptions: {
      // due pagine: il gioco e il visualizzatore dei modelli
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        viewer: resolve(import.meta.dirname, 'viewer.html'),
      },
    },
  },
});
