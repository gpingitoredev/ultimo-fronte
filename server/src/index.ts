/**
 * Server LAN di Ultimo Fronte.
 *
 * Un solo programma fa tutto:
 *   - serve il gioco (la build in client/dist) a chi apre http://<indirizzo>:8080 dal browser;
 *   - ospita la partita sul canale WebSocket /ws (server autoritativo);
 *   - stampa gli indirizzi da dare agli amici collegati alla stessa rete.
 *
 * Avvio dalla cartella del progetto:  pnpm lan
 *
 * ATTENZIONE: il traffico in rete locale non è cifrato. Non usare mai password vere.
 */
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { WebSocketServer } from 'ws';
import { NET_PORT, PhysicsWorld, buildNormandy, initPhysics } from '@uf/shared';
import { Room } from './room.js';

const DIST = resolve(import.meta.dirname, '../../client/dist');
// UF_PORT e non PORT: PORT è spesso già impostata da altri strumenti (es. il server di sviluppo)
const PORT = Number(process.env.UF_PORT) || NET_PORT;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.glb': 'model/gltf-binary',
  '.hdr': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

/** File che conviene comprimere (testo, modelli, cielo HDR); immagini e audio sono già compressi. */
const COMPRESS = new Set(['.html', '.js', '.css', '.json', '.svg', '.glb', '.hdr', '.wasm']);
/** Versioni compresse, preparate una volta sola all'avvio. */
const gzipped = new Map<string, Buffer>();

function precompress(dir: string): void {
  for (const name of readdirSync(dir)) {
    const f = join(dir, name);
    if (statSync(f).isDirectory()) precompress(f);
    else if (COMPRESS.has(extname(f))) {
      const raw = readFileSync(f);
      const gz = gzipSync(raw, { level: 9 });
      if (gz.length < raw.length * 0.9) gzipped.set(f, gz);
    }
  }
}

/** Indirizzi IPv4 di questo PC nella rete locale. */
function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  return out;
}

async function main(): Promise<void> {
  // con "pnpm dev" il gioco lo serve Vite (porta 5173): qui serve solo la partita
  const hasBuild = existsSync(join(DIST, 'index.html'));
  if (!hasBuild) console.log('  (nessuna build in client/dist: servo solo la partita; il gioco lo serve "pnpm dev")');
  const t0 = performance.now();
  if (hasBuild) precompress(DIST);
  const saved = [...gzipped.entries()].reduce((s, [f, g]) => s + statSync(f).size - g.length, 0);
  console.log(`  File compressi: ${gzipped.size} (${(saved / 1048576).toFixed(1)} MB in meno da scaricare, ${Math.round(performance.now() - t0)} ms)`);
  await initPhysics();
  const map = buildNormandy();
  const physics = new PhysicsWorld(map);
  const addrs = lanAddresses();
  const main = addrs[0] ?? 'localhost';
  const room = new Room(map, physics, `http://${main}:${PORT}`);

  const http = createServer((req, res) => {
    // file statici della build; per tutto il resto index.html
    const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0]!)).replace(/^([/\\])+/, '');
    if (!hasBuild) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Server della partita attivo. Il gioco si apre dalla porta 5173 (pnpm dev) oppure avviando con "pnpm lan".');
      return;
    }
    let file = join(DIST, path || 'index.html');
    if (!file.startsWith(DIST)) {
      res.statusCode = 403;
      res.end();
      return;
    }
    if (!existsSync(file) || !statSync(file).isFile()) {
      if (extname(path)) {
        res.statusCode = 404;
        res.end();
        return;
      }
      file = join(DIST, 'index.html');
    }
    const st = statSync(file);
    const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    res.setHeader('Content-Type', MIME[extname(file)] ?? 'application/octet-stream');
    res.setHeader('ETag', etag);
    // i file della build con l'impronta nel nome non cambiano mai; gli altri si ricontrollano (304 se uguali)
    res.setHeader('Cache-Control', path.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    if (req.headers['if-none-match'] === etag) {
      res.statusCode = 304;
      res.end();
      return;
    }
    const gz = gzipped.get(file);
    if (gz && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', gz.length);
      res.end(gz);
      return;
    }
    res.setHeader('Content-Length', st.size);
    createReadStream(file).pipe(res);
  });

  const wss = new WebSocketServer({ server: http, path: '/ws' });
  wss.on('connection', (ws) => room.join(ws));
  wss.on('error', () => undefined); // gli errori di ascolto li gestisce già il server http

  http.on('error', (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') {
      console.log(`  La porta ${PORT} è già usata: probabilmente il server della partita è già acceso.`);
      process.exit(0);
    }
    throw e;
  });
  http.listen(PORT, '0.0.0.0', () => {
    console.log('\n  ULTIMO FRONTE · server LAN pronto\n');
    console.log(`  Su questo PC:        http://localhost:${PORT}`);
    for (const a of addrs) console.log(`  Dagli altri PC:      http://${a}:${PORT}`);
    console.log('\n  Gli altri devono essere collegati alla stessa rete (stesso Wi-Fi o cavo).');
    console.log('  Il traffico non è cifrato: non usare password vere.\n');
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
