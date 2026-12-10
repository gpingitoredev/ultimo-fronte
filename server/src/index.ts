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
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocketServer } from 'ws';
import { NET_PORT, PhysicsWorld, buildNormandy, initPhysics } from '@uf/shared';
import { Room } from './room.js';

const DIST = resolve(import.meta.dirname, '../../client/dist');
const PORT = Number(process.env.PORT) || NET_PORT;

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

/** Indirizzi IPv4 di questo PC nella rete locale. */
function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  return out;
}

async function main(): Promise<void> {
  if (!existsSync(join(DIST, 'index.html'))) {
    console.error('Manca la build del gioco (client/dist). Avvia con "pnpm lan", che la prepara da solo.');
    process.exit(1);
  }
  await initPhysics();
  const map = buildNormandy();
  const physics = new PhysicsWorld(map);
  const addrs = lanAddresses();
  const main = addrs[0] ?? 'localhost';
  const room = new Room(map, physics, `http://${main}:${PORT}`);

  const http = createServer((req, res) => {
    // file statici della build; per tutto il resto index.html
    const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0]!)).replace(/^([/\\])+/, '');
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
    res.setHeader('Content-Type', MIME[extname(file)] ?? 'application/octet-stream');
    res.setHeader('Content-Length', statSync(file).size);
    createReadStream(file).pipe(res);
  });

  const wss = new WebSocketServer({ server: http, path: '/ws' });
  wss.on('connection', (ws) => room.join(ws));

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
