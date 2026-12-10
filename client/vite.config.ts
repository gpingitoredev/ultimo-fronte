import { cpSync, createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Cartella dell'audio fornito dall'utente (fuori da git). */
const AUDIO_DIR = resolve(import.meta.dirname, '../assets/audio');
const MIME: Record<string, string> = { '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };

/** Serve assets/audio come /audio/... in sviluppo e lo copia in dist/audio nella build. */
function userAudio(): Plugin {
  return {
    name: 'user-audio',
    configureServer(server) {
      server.middlewares.use('/audio', (req, res, next) => {
        const rel = normalize(decodeURIComponent((req.url ?? '/').split('?')[0]!)).replace(/^([/\\])+/, '');
        const file = join(AUDIO_DIR, rel);
        if (!file.startsWith(AUDIO_DIR)) return next();
        if (!existsSync(file) || !statSync(file).isFile()) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader('Content-Type', MIME[extname(file)] ?? 'application/octet-stream');
        res.setHeader('Content-Length', statSync(file).size);
        createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      if (existsSync(AUDIO_DIR)) cpSync(AUDIO_DIR, resolve(import.meta.dirname, 'dist/audio'), { recursive: true });
    },
  };
}

export default defineConfig({
  plugins: [userAudio()],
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
