/** Scrive la disposizione di Dog Green in JSON: le anteprime di Blender mostrano la stessa mappa del gioco. */
import { writeFileSync } from 'node:fs';
import { OMAHA, omahaHeight, omahaLayout, omahaSurface } from '../../shared/src/maps/omaha/layout.ts';

const pad = 190, step = 1;
const x0 = OMAHA.x0 - pad, x1 = OMAHA.x1 + pad, z0 = OMAHA.z0 - 60, z1 = OMAHA.z1 + 25;
const nx = Math.round((x1 - x0) / step) + 1, nz = Math.round((z1 - z0) / step) + 1;
const kinds = ['sand', 'shingle', 'road', 'grass', 'marsh', 'dirt'];
const h: number[] = [], s: number[] = [];
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
  const x = x0 + i * step, z = z0 + j * step;
  h.push(+omahaHeight(x, z).toFixed(3));
  s.push(kinds.indexOf(omahaSurface(x, z)));
}
const l = omahaLayout();
writeFileSync(process.argv[2]!, JSON.stringify({ x0, z0, nx, nz, step, kinds, h, s, sea: OMAHA.sea, ...l }));
const count: Record<string, number> = {};
for (const p of l.placements) count[p.m] = (count[p.m] ?? 0) + 1;
console.log(nx, nz, l.placements.length, count);
