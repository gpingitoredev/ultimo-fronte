import { cpSync, createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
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
      // la musica non va sul sito pubblico (licenza da verificare)
      if (process.env.VITE_STATIC === '1') return;
      if (existsSync(join(AUDIO_DIR, 'music'))) cpSync(join(AUDIO_DIR, 'music'), resolve(import.meta.dirname, 'dist/audio/music'), { recursive: true });
    },
  };
}

/**
 * In sviluppo avvia anche il server della partita LAN (porta 8080): così la sala d'attesa
 * trova sempre il server quando il gioco è aperto, senza un secondo comando.
 */
function lanServer(): Plugin {
  let child: ChildProcess | null = null;
  return {
    name: 'lan-server',
    apply: 'serve',
    configureServer(server) {
      if (process.env.UF_NO_LAN) return;
      child = spawn('pnpm', ['--filter', '@uf/server', 'start'], {
        cwd: resolve(import.meta.dirname, '..'),
        stdio: 'inherit',
        env: { ...process.env, UF_DEV: '1', UF_PORT: '8080' },
      });
      const stop = () => {
        child?.kill();
        child = null;
      };
      server.httpServer?.on('close', stop);
      process.on('exit', stop);
    },
  };
}

export default defineConfig({
  // GitHub Pages serve il gioco da una sottocartella (es. /ultimo-fronte/)
  base: process.env.UF_BASE ?? '/',
  plugins: [userAudio(), lanServer()],
  server: {
    // host: true rende il gioco raggiungibile anche dagli altri PC della LAN.
    host: true,
    port: 5173,
    // la partita passa dalla stessa porta della pagina: i browser bloccano volentieri i
    // collegamenti verso altre porte della rete locale
    proxy: { '/ws': { target: 'ws://localhost:8080', ws: true } },
  },
  build: {
    // Rapier include il suo WebAssembly nel bundle: è normale che sia grande.
    chunkSizeWarningLimit: 6000,
    rollupOptions: {
      // tre pagine: Ultimo Fronte, Quattroventi e il visualizzatore dei modelli
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        viewer: resolve(import.meta.dirname, 'viewer.html'),
        quattroventi: resolve(import.meta.dirname, 'quattroventi.html'),
      },
    },
  },
});
