import * as T from 'three';
import type { MapDef } from '@uf/shared';

/** Ombre di contatto, anche fuori dalla regione delle ombre dinamiche. */
const footprints: Record<string, [number, number]> = {
  saloon: [5.6, 2.7],
  saloon_blue: [5.6, 2.7],
  lorry: [8.1, 3.55],
  lorry_wreck: [8.1, 3.55],
  fountain: [4.9, 4.9],
  elm: [5, 5],
  apple_tree: [3.5, 3.5],
  bench44: [2.9, 1.42],
  stall: [4, 2.8],
  cart44: [3.3, 2.72],
  haycart: [3.7, 3.5],
  lamp44: [1.1, 1.1],
  hedge: [6.5, 3.5],
  bound44: [6.5, 3.5],
  stonebank: [4.5, 1.8],
  sandbags: [3, 1.8],
  chest44: [1.51, 1.03],
};
export function groundShadows(map: MapDef) {
  const pos: number[] = [],
    uv: number[] = [],
    ix: number[] = [];
  const h = map.terrain!;
  for (const p of map.placements ?? []) {
    const dims = footprints[p.m];
    if (!dims) continue;
    const c = Math.cos(p.ry),
      s = Math.sin(p.ry);
    const n = Math.ceil(dims[0]),
      m = Math.ceil(dims[1]);
    for (let i = 0; i <= m; i++)
      for (let j = 0; j <= n; j++) {
        const u = j / n,
          v = i / m;
        const a = (u - 0.5) * dims[0] + (p.m === 'hedge' ? 2 : 0),
          b = (v - 0.5) * dims[1];
        const x = p.x + a * c + b * s,
          z = p.z - a * s + b * c;
        const k = pos.length / 3;
        pos.push(x, h.height(x, z) + 0.024, z);
        uv.push(u, v);
        if (i < m && j < n) ix.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2);
      }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(ix);
  const el = document.createElement('canvas');
  el.width = el.height = 64;
  const ctx = el.getContext('2d')!,
    g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0, '#1c1411');
  g.addColorStop(0.58, '#1c1411ad');
  g.addColorStop(1, '#1c141100');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const mat = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(el),
    transparent: true,
    opacity: 0.57,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const obj = new T.Mesh(geo, mat);
  obj.name = 'Ombre di contatto';
  return obj;
}
