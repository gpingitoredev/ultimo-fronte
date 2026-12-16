/** Borgo del giugno 1944. Le quote dei vani e degli ingombri sono comuni a grafica e fisica. */
import type { ColliderBox, MapDef, ModuleInfo, Placement, TerrainDef } from '../mapDef.js';
import { toWorld, type BuildingDef } from '../borgo/building.js';
import { Rng } from '../borgo/rng.js';
import type { Rect } from '../borgo/terrain.js';

export const CASEMENT = { sill: 0.74, top: 2.45, width: 1.48, depth: 0.3 };
const j = (3 - CASEMENT.width) / 2;
const box = (x: number, y: number, z: number, w: number, h: number, l: number): ColliderBox => ({
  c: [x, y, z],
  s: [w, h, l],
  q: [0, 0, 0, 1],
});
const solid = (category: string, ...colliders: ColliderBox[]): ModuleInfo => ({ category, colliders });
const van = solid(
  'veicoli',
  box(0, 0.64, 0, 5.92, 0.74, 2.1),
  box(1.09, 1.63, 0, 1.55, 1.54, 2.02),
  box(2.36, 1.11, 0, 1.34, 0.73, 1.68),
  ...[-1, 1].map((s) => box(-1.43, 1.27, s * 1.04, 3.54, 0.66, 0.1)),
  box(-3.13, 1.27, 0, 0.1, 0.66, 2.08),
  box(-0.43, 1.27, 0, 0.1, 0.66, 2.08),
);
const car = solid('veicoli', box(0, 0.56, 0, 4.28, 0.75, 1.7), box(-0.34, 1.2, 0, 2.35, 0.8, 1.49));
export const townModules: Record<string, ModuleInfo> = {
  casement: solid(
    'muri',
    box(j / 2, 1.5, 0, j, 3, 0.3),
    box(3 - j / 2, 1.5, 0, j, 3, 0.3),
    box(1.5, CASEMENT.sill / 2, 0, CASEMENT.width, CASEMENT.sill, 0.3),
    box(1.5, (3 + CASEMENT.top) / 2, 0, CASEMENT.width, 3 - CASEMENT.top, 0.3),
  ),
  lorry: van,
  lorry_wreck: van,
  saloon: car,
  saloon_blue: car,
  cart44: solid('legno', box(0, 0.58, 0, 1.9, 1, 1.5)),
  fountain: solid('pietra', box(0, 0.32, 0, 3.24, 0.67, 3.24), box(0, 1.52, 0, 0.68, 1.84, 0.68)),
  bench44: solid('legno', box(0, 0.37, 0, 1.95, 0.8, 0.58)),
  worktable: solid('legno', box(0, 0.44, 0, 1.62, 0.88, 0.83)),
  stall: solid('legno', box(0, 0.48, 0, 2.74, 0.96, 1.32), box(0, 2.36, 0, 3.15, 0.42, 1.96)),
  lamp44: solid('ferro', box(0, 1.9, 0, 0.2, 3.8, 0.2)),
  telegraph: solid('legno', box(0, 2.9, 0, 0.23, 5.8, 0.23)),
  waypost: solid('legno', box(0, 1.16, 0, 0.16, 2.32, 0.16)),
  bound44: solid('pietra', box(0, 1.05, 0, 4, 3.14, 1.4)),
  stonebank: solid('pietra', box(0, 0.4, 0, 3, 0.95, 0.52)),
  headrock: solid('roccia', box(0, 0.86, 0, 3.85, 3.3, 2.62)),
  haycart: solid('paglia', box(0, 0.87, 0, 2.2, 1.83, 1.83)),
  elm: solid('legno', box(0, 1.48, 0, 0.56, 3, 0.56)),
  chest44: solid('legno', box(0, 0.18, 0, 1.16, 0.36, 0.62)),
  parapet: solid('legno', box(1.5, 0.43, 1.56, 2.96, 0.89, 0.1), box(1.5, -0.06, 0.8, 3, 0.13, 1.64)),
};
for (const name of [
  'lintel',
  'shutters',
  'truss',
  'brace',
  'eaves44',
  'band',
  'porch',
  'clock44',
  'shop',
  'curb',
  'crop',
  'wild',
  'ropeBuoy',
  'skyline',
  'awning',
  'cable',
  'barrier',
  'drain',
  'cross44',
  'vine',
  'loose_stone',
])
  townModules[name] = solid('dettagli');

// Ogni vetrina ha spalle vere. Le persiane restano aperte contro la facciata.
const finishes = [0x335d60, 0x923f34, 0x4c6446, 0x466278, 0x804734, 0x536751];
const stone = [0xfff0d7, 0xd4c0ac, 0xe6dbca, 0xffefd7, 0xd4cebf, 0xe1e0cf];
export const SHOP_NAMES = [
  'MAIRIE',
  'HÔTEL DU PORT',
  'BOULANGERIE',
  'CAFÉ DES MARINS',
  'ÉPICERIE',
  'POSTES',
  'AU BON CIDRE',
  'AUBERGE',
];
export function dressBuilding(list: Placement[], b: BuildingDef, index: number): Placement[] {
  const out: Placement[] = [];
  const front = (p: Placement) => Math.cos(p.ry - b.rot) > 0.99;
  const variant = index % finishes.length;
  const trim = finishes[variant]!;
  const home = b.kind === 'house',
    ruin = b.damage === 3;
  const halfTimber = home && !ruin && (variant === 1 || variant === 3 || index === 31);
  const business = new Map([
    [2, 0],
    [3, 1],
    [31, 2],
    [32, 3],
    [36, 4],
    [37, 5],
    [6, 6],
    [12, 7],
  ]).get(index);
  const local = (m: string, x: number, y: number, z: number, ry = 0, tint?: number) =>
    out.push({ m, ...toWorld(b, x, z), y: b.base + y, ry: b.rot + ry, tint });
  const door = list.find((p) => p.m.startsWith('wall_door') && front(p));
  const style = halfTimber ? 'lime' : home && variant === 2 ? 'brick44' : 'norman';
  for (const p of list) {
    const add = (m: string, tint?: number) => out.push({ m, x: p.x, y: p.y, z: p.z, ry: p.ry, tint });
    const ground = Math.abs(p.y - b.base) < 0.03;
    const back = Math.cos(p.ry - b.rot) < -0.99;
    const side = !front(p) && !back;
    const zLocal = (p.x - b.ox) * Math.sin(b.rot) + (p.z - b.oz) * Math.cos(b.rot);
    const xLocal = (p.x - b.ox) * Math.cos(b.rot) - (p.z - b.oz) * Math.sin(b.rot);
    const rearBay = side && (Math.sin(p.ry - b.rot) > 0 ? zLocal < 3.1 : zLocal < 0.1);
    // Nessuna finestra dietro le rampe, sugli impalcati persi o nel vuoto della navata.
    const blind = (b.floors > 1 && (back || rearBay) && !ruin) || (b.kind === 'church' && !ground) || (ruin && !ground);
    if (b.kind === 'tower' && p.y - b.base === 12 && p.m.startsWith('wall_window')) p.m = 'wall';
    if (p.m.startsWith('wall_window')) p.m = blind ? 'wall' : 'casement';
    if (home && !ruin && front(p) && p.m === 'wall') p.m = 'casement';
    if (home && !ruin && ground && side && !rearBay && p.m === 'wall') p.m = 'casement';
    if (ground && b.kind === 'church' && front(p) && p.m === 'wall') p.m = 'casement';
    if (home && ground && !ruin && side && b.d === 4 && zLocal > 4 && zLocal < 7 && Math.sin(p.ry - b.rot) > 0)
      p.m = 'wall_door';
    if (home && p.m === 'casement') {
      add('shutters', trim);
      if (front(p) && !ground && b.floors >= 3 && xLocal > 2.9 && xLocal < 3.1) add('parapet');
    }
    if (p.m.startsWith('wall_door')) {
      add('lintel', trim);
      if (p === door && business !== undefined) local('shop', b.w * 1.5, 2.72, b.d * 3 + 0.27, 0, business);
      if (p === door && home && !ruin && business === undefined && b.damage === 0) add('porch', trim);
    }
    if (p.m === 'wall' || p.m === 'casement' || p.m.startsWith('wall_door')) {
      if (halfTimber) add(p.m === 'wall' ? 'brace' : 'truss');
      else if (!ruin) add('band');
      if (ground && business !== undefined && front(p) && p.m === 'casement' && business !== 0) add('awning', trim);
      if (home && p.m === 'wall' && ground && back && variant % 2 === 0) add('vine');
    }
    if (p.m === 'cornice' && home) add('eaves44');
    if (home) {
      p.style = style;
      p.tint = stone[variant];
    }
    // Le corsie di arrivo a porte, finestre e scale rimangono libere.
    if (home && ['crate', 'barrel', 'rubble_small'].includes(p.m)) continue;
    if (home && !ruin && p.m === 'floor_broken') p.m = 'floor';
    out.push(p);
  }
  if (b.kind === 'tower') {
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      local('clock44', 3 + 3.18 * Math.sin(a), 13.56, 3 + 3.18 * Math.cos(a), a);
    }
  }
  if (b.kind === 'church') {
    local('cross44', 9, 3.9, 12.25);
    for (const x of [3.8, 14.2]) for (const z of [3, 5.3, 7.6]) local('bench44', x, 0, z, Math.PI);
  }
  if (home && !ruin && b.d === 4) {
    local('worktable', b.w * 1.5, 0, 5.2);
    local('bench44', b.w * 1.5, 0, 4.25);
  } else if (home && !ruin && b.w >= 3) {
    local('worktable', b.w * 1.5, 0, 2.96);
  }
  return out;
}

export function addStreets(out: Placement[], t: TerrainDef, fields: Rect[]) {
  const rng = new Rng(19440606);
  const put = (m: string, x: number, z: number, ry = 0, dy = 0, tint?: number) =>
    out.push({ m, x, z, ry, y: t.height(x, z) + dy, tint });
  const pi = Math.PI;
  // Mercato del borgo. Asse della spiaggia e vie laterali liberi.
  put('fountain', 4.9, -17);
  for (const z of [-19.8, -23.9]) put('stall', -7, z, pi / 2, 0, z === -19.8 ? 0x965044 : 0x40655f);
  put('bench44', 8.4, -17, pi / 2);
  put('bench44', 4.9, -20.3, pi);
  put('cart44', -10.7, -14.5, -0.51);
  put('cart44', -36, -57.7, 0.15);
  put('saloon_blue', 2.03, -1.35, -pi / 2 + 0.07);
  put('saloon', 11.1, -23.2, 0.09);
  put('saloon', -26, -7.55, 0.09);
  put('saloon_blue', 29.92, -32.3, pi / 2 - 0.06);
  put('saloon', 16.65, -58, -0.16);
  put('lorry_wreck', -29, -27.1, pi / 2 + 0.18);
  put('waypost', 3.65, 13.2, -0.18);
  put('waypost', -5.3, -15.1, 0.36);
  // Marciapiedi lungo il corso e i bracci della croce.
  for (const s of [-1, 1]) {
    for (let z = -67.5; z <= 12; z += 3) {
      if ((z >= -27 && z <= -4) || (z >= -61 && z <= -54)) continue;
      put('curb', s * 3.59, z, pi / 2);
    }
    for (let x = -70.5; x <= 71; x += 3) {
      if (Math.abs(x) > 4 && !(s < 0 && Math.abs(x) < 15)) put('curb', x, -8 + s * 3.55);
      if (Math.abs(x) > 4 && Math.abs(Math.abs(x) - 30) > 2) put('curb', x, -57.5 + s * 2.99);
    }
    for (const z of [-23, -14]) put('lamp44', s * 11.9, z);
    for (const z of [-50, -33, 11.95]) put('lamp44', s * 3.51, z);
    for (const x of [-55, -32, 29, 55.94]) put('lamp44', x, -8 + s * 3.32);
    for (const x of [17.6, 20.6, 23.6, 26.6, 29.6, 32.6]) put('stonebank', s * x, 3.65);
    for (let i = 0; i < 8; i++) put('drain', s * 2.7, -4 + i * -8);
  }
  for (let z = 16; z >= -54; z -= 14) {
    put('telegraph', -3.88, z);
    if (z > -54) put('cable', -3.88, z);
  }
  // Olmi, terrapieni e file di grano ai lati del corso.
  for (const [x, z] of [
    [-8, 13.8],
    [8.6, 14.3],
    [-13, -2.1],
    [12.9, -2.1],
    [8.7, -13.5],
    [-10.8, -24.4],
    [-5.7, -29],
    [17, -27],
    [-42, -45],
    [56, -5],
  ])
    put('elm', x, z, rng.range(0, pi * 2));
  for (const f of fields) {
    put('haycart', f.x0 + 2.7, f.z0 + 2.5, rng.range(-0.5, 0.5));
    for (let x = f.x0 + 1.6; x < f.x1 - 1; x += 1.36)
      for (let z = f.z0 + 2; z < f.z1 - 1; z += 2.6) {
        if (Math.abs(x) > 41) put('crop', x, z, rng.range(-0.06, 0.06), -0.02, rng.pick([0xbd9c5e, 0xa59553, 0xb7a05d]));
        else put('wild', x, z, rng.range(0, pi));
      }
  }
  for (let i = 0; i < 420; i++) {
    const x = rng.range(-72, 72),
      z = rng.range(12, 37);
    if (Math.abs(x) > 4) put('wild', x, z, rng.range(0, pi), -0.03);
  }
  // I confini seguono realmente la quota del suolo e aprono sullo sfondo lontano.
  for (let k = -73; k <= 74; k += 4) {
    const road = Math.abs(k) < 3 || Math.abs(Math.abs(k) - 30) < 2;
    put(road ? 'barrier' : 'bound44', k, -74.7);
    if (road) put('bound44', k, -77.4);
    if (k % 3 !== 0) put('skyline', k, -rng.range(79, 87), rng.range(-0.4, 0.4));
    for (const s of [-1, 1]) {
      if (k < 26) {
        const end = Math.abs(k + 8) < 3 || Math.abs(k + 57) < 3;
        put(end ? 'barrier' : 'bound44', s * 74.7, k, (s * pi) / 2);
        if (end) put('bound44', s * 77.4, k, (s * pi) / 2);
        if (k % 3 !== 0) put('skyline', s * rng.range(79, 86), k, (s * pi) / 2);
      } else if (k < 61) {
        put('headrock', s * 74.65, k, (s * pi) / 2);
        put('headrock', s * 78, k + 1.6, (s * pi) / 2, 1.15);
      } else put('ropeBuoy', s * 74.8, k, pi / 2, -t.height(s * 74.8, k));
    }
    put('ropeBuoy', k, 74.8, 0, -t.height(k, 74.8));
  }
}

export function townSupplies(t: TerrainDef, defs: BuildingDef[]): NonNullable<MapDef['supplies']> {
  const goods: NonNullable<MapDef['supplies']> = [];
  const add = (x: number, z: number, item: string, yaw = 0, y = t.height(x, z)) =>
    goods.push({ pos: { x, y, z }, item, yaw });
  // Le casse di legno appoggiano sul terreno. La dotazione è quella del gioco.
  add(-2.18, 51.92, 'uf_ecume', 0.16);
  add(-2.44, 43.7, 'ammo', 0.14);
  add(-39.8, 51.9, 'revolver_5');
  // casse mediche ('medkit') e di granate ('grenades') sparse in tutta la mappa:
  // in paese, sulla scogliera e vicino alla spiaggia
  add(36.8, 52.4, 'medkit');
  add(-49.3, 45, 'grenades', 0.2);
  add(47.7, 44, 'uf_verger');
  add(-2.26, 23, 'store', -0.16);
  add(2.63, 8, 'grenades', -0.08);
  add(-1.9, 9.78, 'submachinegun_2', 0.11);
  add(6.6, -14.5, 'store');
  add(-8.8, -17.6, 'ammo');
  add(0, -29, 'uf_galet');
  add(-23, -57, 'medkit');
  add(-54, 5.9, 'medkit');
  add(54.6, 6.6, 'uf_vire');
  add(15, -45.5, 'grenades');
  add(1.35, -65.4, 'uf_vigie');
  add(63, -8.7, 'medkit');
  add(-61, -9.6, 'uf_ronce');
  const indoor = ['uf_aigle', 'uf_orage', 'assaultrifle_4', 'uf_bocage', 'uf_orne', 'shotgun_3'];
  // nelle case, dove prima c'era solo la scorta grande: a turno scorta, cassa medica, granate
  const kits = ['store', 'medkit', 'grenades'];
  let art = 0, kit = 0;
  for (const [i, b] of defs.entries()) {
    if (b.damage === 3 || (i % 3 !== 0 && i !== 31 && i !== 32)) continue;
    const p = toWorld(b, 1.17, b.d * 3 - 2.55);
    const item = i % 5 === 0 ? 'ammo' : i % 5 === 2 ? kits[kit++ % kits.length]! : indoor[art++ % indoor.length]!;
    add(p.x, p.z, item, b.rot, b.base);
  }
  return goods;
}
