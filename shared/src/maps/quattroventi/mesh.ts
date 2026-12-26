/**
 * La forma dell'isola come triangoli: la usano il gioco (Three.js) e Blender, così si vede la stessa cosa.
 * Sopra: una griglia di 1 m che segue il ciglio. Sotto: roccia a strati che si stringe nel vuoto.
 */
import { fbm } from '../borgo/terrain.js';
import { PLAZA_R, WINDS, climates, edgeRadius, islandHeight, type Wind } from './island.js';

export interface TriMesh {
  position: number[];
  /** colore per vertice, sRGB 0..1; i triangoli non condividono i vertici (facce piatte) */
  color: number[];
}
type P = [number, number, number];
type C = [number, number, number];
const hex = (h: number): C => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const mixC = (a: C, b: C, t: number): C => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** piano, macchie, parete */
const PAINT: Record<Wind, [C, C, C]> = {
  tramontana: [hex(0xf3f8fc), hex(0xd6e7f2), hex(0x86bfdc)],
  scirocco: [hex(0xf0c987), hex(0xe6b36a), hex(0xd27a41)],
  ponente: [hex(0x7cc04a), hex(0x5fa83f), hex(0x8b7a55)],
  levante: [hex(0x5d5563), hex(0x4a4350), hex(0x39333f)],
};
const STONE = [hex(0xe9dfc8), hex(0xd8cbb0), hex(0xbfb296)] as const;
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function paint(x: number, z: number, ny: number, y: number): C {
  const c = climates(x, z), steep = smooth(0.9, 0.68, ny), spot = smooth(0.48, 0.6, fbm(x / 5, z / 5, 3, 77));
  let out: C = [0, 0, 0];
  for (const w of WINDS) {
    const [a, b, wall] = PAINT[w];
    let t = mixC(mixC(a, b, spot), wall, steep);
    if (w === 'levante') {
      // vicino al cratere la roccia è arroventata
      const hot = smooth(7.2, 5.2, Math.hypot(x - 37, z)) * 0.75;
      t = mixC(t, hex(0xd4481c), hot);
    }
    if (w === 'scirocco') t = mixC(t, hex(0xb85f33), steep * smooth(0.35, 0.6, (y * 0.9) % 1)); // strati della mesa
    out = [out[0] + t[0] * c[w], out[1] + t[1] * c[w], out[2] + t[2] * c[w]];
  }
  // lago gelato, sponda dello stagno
  const lake = Math.hypot(x / 8.4, (z + 21.5) / 5.4);
  if (lake < 1.1) out = mixC(hex(0x9adcf2), out, smooth(0.92, 1.08, lake));
  const pond = Math.hypot(x + 19.5, z + 9.5);
  if (pond < 9) out = mixC(hex(0xcdbb7c), out, smooth(6.4, 8.4, pond));
  const r = Math.hypot(x, z);
  if (r < PLAZA_R + 1.5) {
    // piazza: anelli di pietra e una rosa dei venti
    const a = Math.atan2(z, x), ray = Math.abs(Math.sin(a * 2)) < 0.16 * (1 - r / 16) + 0.05;
    let s = STONE[Math.floor(r / 1.9) % 2]!;
    if (r > 11.8) s = STONE[2];
    if (ray && r < 11.8) s = hex(0xdb9d3a);
    out = mixC(s, out, smooth(PLAZA_R, PLAZA_R + 1.5, r));
  }
  return out;
}

export function islandMesh(): TriMesh {
  const position: number[] = [], color: number[] = [];
  const tri = (a: P, b: P, c: P, col?: C) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    if (l < 1e-6) return;
    const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
    const k = 0.955 + 0.09 * fbm(cx * 2.3, cz * 2.3 + cy, 1, 5), t = col ?? paint(cx, cz, ny / l, cy);
    position.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) color.push(t[0] * k, t[1] * k, t[2] * k);
  };

  // sopra: i vertici appena fuori dal ciglio si appoggiano sul ciglio
  const N = 55;
  const v = (ix: number, iz: number): P | null => {
    let x = ix, z = iz;
    const r = Math.hypot(x, z), a = Math.atan2(z, x), R = edgeRadius(a);
    if (r > R + 1.45) return null;
    if (r > R - 0.35) { x = Math.cos(a) * R; z = Math.sin(a) * R; }
    return [x, islandHeight(x * 0.9999, z * 0.9999), z];
  };
  for (let iz = -N; iz < N; iz++) for (let ix = -N; ix < N; ix++) {
    const a = v(ix, iz), b = v(ix + 1, iz), c = v(ix, iz + 1), d = v(ix + 1, iz + 1);
    if (a && b && c && d) { tri(a, c, b); tri(b, c, d); }
    else if (a && b && c) tri(a, c, b);
    else if (b && c && d) tri(b, c, d);
    else if (a && c && d) tri(a, c, d);
    else if (a && b && d) tri(a, d, b);
  }

  // sotto: anelli che si stringono, ogni spicchio nel colore del suo clima
  const S = 132, LV: [number, number][] = [[1.0, 0], [1.025, -1.3], [0.985, -3.4], [0.9, -6.5], [0.8, -9], [0.64, -15], [0.5, -19], [0.33, -28], [0.16, -36], [0.02, -45]];
  const ring = (l: number, i: number): P => {
    const a = ((i % S) / S) * Math.PI * 2, R = edgeRadius(a), [k, y] = LV[l]!;
    const n = l === 0 ? 0 : (fbm(Math.cos(a) * 4 + l * 3.1, Math.sin(a) * 4 + l, 3, 31) - 0.5) * (l < 2 ? 0.05 : 0.26);
    const x = Math.cos(a) * R * (k + n * k), z = Math.sin(a) * R * (k + n * k);
    return [x, l === 0 ? islandHeight(x * 0.9999, z * 0.9999) : y + n * 9, z];
  };
  for (let l = 0; l + 1 < LV.length; l++) for (let i = 0; i < S; i++) {
    const a = ring(l, i), b = ring(l, i + 1), c = ring(l + 1, i), d = ring(l + 1, i + 1);
    const cl = climates(a[0] * 1.2, a[2] * 1.2), dark = Math.min(1, l / 8);
    let col: C = [0, 0, 0];
    for (const w of WINDS) {
      const wall = l === 0 ? PAINT[w][1] : mixC(PAINT[w][2], hex(0x3b3a52), 0.18 + dark * 0.5);
      col = [col[0] + wall[0] * cl[w], col[1] + wall[1] * cl[w], col[2] + wall[2] * cl[w]];
    }
    tri(a, b, c, col); tri(b, d, c, col);
  }
  return { position, color };
}
