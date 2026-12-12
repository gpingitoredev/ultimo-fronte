import type { ColliderBox, ModuleInfo, Placement, TerrainDef } from '../mapDef.js';
import { Rng } from '../borgo/rng.js';

export const PIER = { length: 16, width: 2.64, top: 0.62, x: -51.4, z: 59.8 };
export const POST_ROWS = [-7.3, -4.4, -1.5, 1.4, 4.3, 7.3];

function box(x: number, y: number, z: number, w: number, h: number, l: number): ColliderBox {
  return { c: [x, y, z], s: [w, h, l], q: [0, 0, 0, 1] };
}

/** Origine del pontile sul piano di calpestio. Lo scafo poggia capovolto sulla sabbia. */
export const coastModules: Record<string, ModuleInfo> = {
  pier: { category: 'legno', colliders: [
    box(0, -0.15, 0, PIER.width, 0.30, PIER.length),
    ...POST_ROWS.flatMap(z => [-1, 1].map(s => box(s * 1.29, -0.96, z, .24, 2.8, .24))),
    ...[-1, 1].map(s => box(s * 1.04, -.44, 0, .23, .42, PIER.length)),
  ] },
  dory: { category: 'legno', colliders: [
    box(0, .33, -.24, 1.63, .82, 3.64), box(0, .43, 1.95, .91, .87, .93),
  ] },
  granite: { category: 'roccia', colliders: [
    box(0, .41, 0, 2.13, 1.14, 1.76), box(1.33, .13, .33, 1.12, .68, 1.21),
  ] },
  driftwood: { category: 'legno', colliders: [box(0, .1, 0, 2.82, .31, .33)] },
  marram: { category: 'erba', colliders: [] },
  shingle: { category: 'ghiaia', colliders: [] },
};

/** Seme indipendente: il dettaglio della costa non cambia mai case, frutteti e percorsi. */
export function addCoast(out: Placement[], t: TerrainDef): void {
  const rng = new Rng(64061944);
  const place = (m: string, x: number, z: number, ry: number) =>
    out.push({ m, x, y: t.height(x, z), z, ry });
  out.push({ m: 'pier', x: PIER.x, y: PIER.top, z: PIER.z, ry: 0 });
  place('dory', -24.4, 51.2, 1.04);
  place('dory', 66.5, 56.8, -1.24);
  for (const [x, z] of [[-69, 50], [-65, 48], [-70, 56], [-63, 64], [-12, 45], [34, 45], [63, 53], [69, 52], [68, 63], [66, 66]]) {
    place('granite', x, z, rng.range(0, 6.28));
  }
  for (const [x, z] of [[-29, 54], [-46, 49], [-16, 54], [12, 51], [32, 54], [52, 50]]) {
    place('driftwood', x, z, rng.range(-.47, .47));
  }
  for (let i = 0; i < 145; ++i) {
    const x = rng.range(-73, 73);
    if (Math.abs(x) < 6) continue;
    const z = i < 95 ? rng.range(41.8, 44.8) : rng.range(35, 40);
    place('marram', x, z, rng.range(0, Math.PI * 2));
  }
  for (let i = 0; i < 124; ++i) {
    place('shingle', rng.range(-74, 74), rng.range(46, 57), rng.range(0, 6.28));
  }
}
