/**
 * Mappa "Normandia, giugno 1944" (150 x 150 m), riproducibile da un seme.
 *
 *   nord (-Z)  altopiano: villaggio normanno in pietra con tetti d'ardesia, chiesa con
 *              campanile a guglia, piazza, campi chiusi da siepi (bocage), frutteti
 *   centro     ciglio della scogliera: bunker, trincee di sacchi, postazioni, filo spinato;
 *              al centro un canalone ("draw") con la strada che scende alla spiaggia
 *   sud (+Z)   spiaggia: muro di cemento, ricci anticarro, pali minati, crateri,
 *              mezzi da sbarco arenati, un carro distrutto; poi il mare
 */
import modules from '../borgo/modules.colliders.json' with { type: 'json' };
import type { BoxDef, MapDef, ModuleInfo, Placement, SpawnPoint } from '../mapDef.js';
import type { Vec3 } from '../../math.js';
import { buildingRect, generateBuilding, type BuildingDef } from '../borgo/building.js';
import { Rng } from '../borgo/rng.js';
import { Terrain, fbm, type Pad, type Rect } from '../borgo/terrain.js';

import { addCoast, coastModules } from './coast.js';
import { addStreets, dressBuilding, townModules, townSupplies } from './town.js';

const HALF = 75;
const SEED = 1906;
/** il villaggio sta a nord di questa linea */
const VILLAGE_Z = 16;
const LIMIT = 71;

/** Pietre normanne: grigi caldi e beige (moltiplicano la texture del granito). */
const STONE_TINTS = [0xffffff, 0xf2ede4, 0xe8e0d2, 0xf6efe0, 0xe2ddd6, 0xefe6d6];

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Forma del terreno: altopiano → scogliera → spiaggia → mare. */
export function normandyHeight(x: number, z: number): number {
  const plateau = 7 + (fbm(x / 40, z / 40, 4, SEED) - 0.5) * 1.6;
  // il canalone al centro rende la discesa più lunga e dolce
  const draw = 1 - smooth(6, 16, Math.abs(x));
  const z0 = 22 - 10 * draw;
  const z1 = 40 + 2 * draw;
  const beach = 1.6 - ((z - 40) / 32) * 3.1; // 1.6 al piede della scogliera, -1.5 a z = 72
  let h: number;
  if (z <= z0) h = plateau;
  else if (z >= z1) h = beach;
  else {
    const t = (z - z0) / (z1 - z0);
    const k = t * t * (3 - 2 * t);
    h = plateau * (1 - k) + 1.6 * k;
    // creste e avvallamenti a metà pendio
    h += (fbm(x / 9, z / 9, 3, SEED + 3) - 0.5) * 2.2 * Math.sin(Math.PI * t) * (1 - draw * 0.7);
  }
  // Battigia irregolare e fondale calpestabile. Dopo il confine prosegue la scarpata.
  if (z > 43) {
    const shoal = .105 * Math.sin(x * .14) + .064 * Math.sin(x * .37 + z * .15);
    h += shoal * smooth(43, 53, z) * (1 - smooth(58, 63, z));
    if (z > 63) h = -.628125 - .57 * (1 - Math.exp(-(z - 63) * .17)) - Math.max(0, z - HALF) * .13;
  }
  // a nord, est e ovest oltre il confine: si scende verso la campagna
  const r = Math.max(Math.abs(x), -z);
  if (r > HALF - 4 && z < 40) {
    const d = r - (HALF - 4);
    h += smooth(0, 27, d) * (1 - smooth(15, 40, z)) *
      (3 + 2.8 * Math.sin(x * .07 + z * .063) + 2.4 * Math.cos(z * .12 - x * .028));
  }
  return h;
}

/** Sabbia dal piede della scogliera in giù. */
export function normandySand(_x: number, z: number): number {
  return smooth(36, 41, z);
}

const overlaps = (a: Rect, b: Rect, m = 0) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;

function originFor(rect: Rect, rot: number): { ox: number; oz: number } {
  const r = ((Math.round(rot / (Math.PI / 2)) % 4) + 4) % 4;
  if (r === 0) return { ox: rect.x0, oz: rect.z0 };
  if (r === 2) return { ox: rect.x1, oz: rect.z1 };
  if (r === 1) return { ox: rect.x0, oz: rect.z1 };
  return { ox: rect.x1, oz: rect.z0 };
}

export type NormandyMap = MapDef & { buildings: BuildingDef[] };

export function buildNormandy(): NormandyMap {
  const rng = new Rng(SEED);
  const defs: BuildingDef[] = [];
  const taken: Rect[] = [];

  const SQUARE: Rect = { x0: -14, z0: -26, x1: 14, z1: -8 };
  const ROADS: Rect[] = [
    SQUARE,
    { x0: -3, z0: -HALF, x1: 3, z1: 44 }, // strada principale: dal nord giù per il canalone fino alla spiaggia
    { x0: -HALF, z0: -11, x1: HALF, z1: -5 }, // strada est-ovest
    { x0: -HALF, z0: -60, x1: HALF, z1: -55 }, // strada a nord del paese
    { x0: 28.5, z0: -HALF, x1: 31.5, z1: -11 }, // vicolo est
    { x0: -31.5, z0: -HALF, x1: -28.5, z1: -11 }, // vicolo ovest
  ];
  // campi chiusi dalle siepi a sud-ovest e sud-est del paese (niente case lì)
  const FIELDS: Rect[] = [
    { x0: -70, z0: -2, x1: -42, z1: 16 },
    { x0: -38, z0: -2, x1: -10, z1: 16 },
    { x0: 10, z0: -2, x1: 38, z1: 16 },
    { x0: 42, z0: -2, x1: 70, z1: 16 },
    { x0: -70, z0: -40, x1: -50, z1: -16 },
  ];

  const tryAdd = (r: Rect, rot: number, w: number, d: number, extra: Partial<BuildingDef> = {}): boolean => {
    if (r.x0 < -LIMIT || r.x1 > LIMIT || r.z0 < -LIMIT || r.z1 > VILLAGE_Z) return false;
    if (taken.some((t) => overlaps(t, r, 3))) return false;
    if (ROADS.some((s) => overlaps(s, r, 0.9))) return false;
    if (FIELDS.some((f) => overlaps(f, r, 1))) return false;
    const { ox, oz } = originFor(r, rot);
    const roll = rng.next();
    const damage = (roll < 0.18 ? 0 : roll < 0.52 ? 1 : roll < 0.82 ? 2 : 3) as BuildingDef['damage'];
    defs.push({
      kind: 'house', ox, oz, rot, w, d,
      floors: w >= 3 && rng.chance(0.4) ? 3 : rng.chance(0.1) ? 1 : 2,
      damage, seed: rng.int(1, 1e9), tint: rng.pick(STONE_TINTS),
      base: Math.round(normandyHeight((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2) * 20) / 20,
      style: 'norman',
      ...extra,
    });
    taken.push(r);
    return true;
  };

  // chiesa (a ovest della strada) e campanile (a est) sul lato nord della piazza
  const church = tryAdd({ x0: -24, z0: -44, x1: -6, z1: -32 }, 0, 6, 4, { kind: 'church', floors: 2, damage: 2, tint: 0xf4eee2 });
  const tower = tryAdd({ x0: 6, z0: -44, x1: 12, z1: -38 }, 0, 2, 2, { kind: 'tower', floors: 5, damage: 0, tint: 0xf0e8da });
  if (!church || !tower) throw new Error('chiesa o campanile non piazzati');

  // case lungo le strade
  const SIDEWALK = 1.5;
  for (const s of ROADS) {
    const alongX = s.x1 - s.x0 >= s.z1 - s.z0 || s === SQUARE;
    const sides: { rot: number; build: (c: number, W: number, D: number) => Rect }[] = [];
    if (alongX || s === SQUARE) {
      sides.push({ rot: 0, build: (c, W, D) => ({ x0: c, x1: c + W, z0: s.z0 - SIDEWALK - D, z1: s.z0 - SIDEWALK }) });
      sides.push({ rot: Math.PI, build: (c, W, D) => ({ x0: c, x1: c + W, z0: s.z1 + SIDEWALK, z1: s.z1 + SIDEWALK + D }) });
    }
    if (!alongX || s === SQUARE) {
      sides.push({ rot: Math.PI / 2, build: (c, W, D) => ({ x0: s.x0 - SIDEWALK - D, x1: s.x0 - SIDEWALK, z0: c, z1: c + W }) });
      sides.push({ rot: -Math.PI / 2, build: (c, W, D) => ({ x0: s.x1 + SIDEWALK, x1: s.x1 + SIDEWALK + D, z0: c, z1: c + W }) });
    }
    for (const side of sides) {
      const horizontal = side.rot === 0 || side.rot === Math.PI;
      const from = horizontal ? s.x0 : s.z0;
      const to = horizontal ? s.x1 : Math.min(s.z1, VILLAGE_Z);
      let cursor = from + rng.range(0, 3);
      while (cursor < to) {
        const w = rng.chance(0.5) ? 2 : 3;
        const d = rng.chance(0.2) ? 4 : 2;
        if (cursor + w * 3 > to + 1) break;
        const ok = tryAdd(side.build(cursor, w * 3, d * 3), side.rot, w, d);
        cursor += ok ? w * 3 + 3 + (rng.chance(0.25) ? 6 : 0) : 3;
      }
    }
  }

  // Fronti del corso e piazza. Lascia un vicolo passante fra due isolati.
  FIELDS[1]!.x1 = -14;
  FIELDS[2]!.x0 = 14;
  const lot = (x0: number, z0: number, w: number, d: number, turn: number, floors: number) => {
    const x1 = x0 + (turn % 2 ? d : w) * 3;
    const z1 = z0 + (turn % 2 ? w : d) * 3;
    if (!tryAdd({ x0, z0, x1, z1 }, turn * Math.PI / 2, w, d, { floors, damage: 0 }))
      throw new Error(`Lotto non libero: ${x0} ${z0}`);
  };
  lot(-10.8, 1, 3, 2, 1, 2);
  lot(4.8, 2, 3, 2, -1, 3);
  lot(57, -34, 3, 2, 0, 1);
  lot(46, -35, 3, 2, 1, 2);
  lot(-49, -34, 2, 2, 1, 2);
  // Due botteghe di fronte alla strada trasversale.
  for (const sign of [-1, 1]) {
    const x0 = sign < 0 ? -25 : 16;
    const r = { x0, z0: -3.4, x1: x0 + 9, z1: 2.6 };
    const field = FIELDS[sign < 0 ? 1 : 2]!;
    field.z0 = 5;
    if (!tryAdd(r, Math.PI, 3, 2, { floors: 2, damage: 1 })) throw new Error('Facciata non libera');
  }
  // Le due case affacciate sulla piazza sono il municipio e l'albergo.
  Object.assign(defs[2]!, { floors: 2, damage: 0 });
  Object.assign(defs[3]!, { floors: 2, damage: 0 });
  ROADS.push({x0:-27,x1:28,z0:-31,z1:-27},{x0:-49,x1:49,z0:-46.8,z1:-44.8},
    {x0:-40.7,x1:-38.7,z0:-44,z1:-9},{x0:12.9,x1:14.5,z0:-55,z1:-10});
  const pads: Pad[] = defs.map((d) => ({ ...buildingRect(d), height: d.base }));
  const terrain = new Terrain(HALF, pads, ROADS, normandyHeight, normandySand, 0);
  const ground = (x: number, z: number) => terrain.height(x, z);

  const placements: Placement[] = [];
  const smoke: Vec3[] = [];
  for (const [i,d] of defs.entries()) {
    const res = generateBuilding(d);
    placements.push(...dressBuilding(res.placements, d, i));
    smoke.push(...res.smoke);
  }
  const put = (m: string, x: number, z: number, ry = 0, dy = 0) => placements.push({ m, x, y: ground(x, z) + dy, z, ry });

  // --- bocage: siepi attorno ai campi, con un varco per campo
  for (const f of FIELDS) {
    const gateSide = rng.int(0, 3);
    const edges: [number, number, number, number, number][] = [
      [f.x0, f.z0, f.x1, f.z0, 0],
      [f.x0, f.z1, f.x1, f.z1, 1],
      [f.x0, f.z0, f.x0, f.z1, 2],
      [f.x1, f.z0, f.x1, f.z1, 3],
    ];
    for (const [ax, az, bx, bz, side] of edges) {
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.floor(len / 4);
      const gate = side === gateSide ? Math.floor(n / 2) : -1;
      for (let i = 0; i < n; i++) {
        if (gate >= 0 && (i === gate || i === gate + 1)) continue;
        const t = (i * 4) / len;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        const alongX = side < 2;
        // il modulo siepe va lungo +X: lungo Z serve una rotazione di -90°
        put('hedge', x, alongX ? z : z + 4, alongX ? 0 : Math.PI / 2, -0.15);
      }
    }
    // frutteti e crateri nei campi
    const orchard = rng.chance(0.5);
    for (let x = f.x0 + 4; x < f.x1 - 3; x += 6) {
      for (let z = f.z0 + 4; z < f.z1 - 3; z += 6) {
        if (orchard && rng.chance(0.75)) put('apple_tree', x + rng.range(-1, 1), z + rng.range(-1, 1), rng.range(0, 6));
        else if (!orchard && rng.chance(0.12)) put('crater', x + rng.range(-2, 2), z + rng.range(-2, 2), rng.range(0, 6), -0.05);
      }
    }
  }

  // --- difese sul ciglio della scogliera
  for (const [x, z] of [[-44, 23], [-18, 21], [20, 21], [46, 23]] as const) put('bunker', x, z, 0, -0.2);
  // trincea di sacchi lungo il ciglio, con postazioni
  for (let x = -68; x <= 68; x += 2.2) {
    if (Math.abs(x) < 9) continue;
    if ([-44, -18, 20, 46].some((bx) => Math.abs(x - bx) < 5.5)) continue;
    if (rng.chance(0.15)) continue;
    put('sandbags', x, 18.5 + Math.sin(x * 0.2) * 0.8, rng.range(-0.08, 0.08));
  }
  for (const x of [-58, -30, 8.5, 33, 58]) put('sandbags_nest', x, 16, Math.PI * 0.25);
  // filo spinato sul pendio (con dei varchi)
  for (const zz of [30, 35]) {
    for (let x = -70; x < 70; x += 4) {
      if (Math.abs(x + 2) < 10 || rng.chance(0.18)) continue;
      put('barbed_wire', x, zz + rng.range(-0.8, 0.8), rng.range(-0.06, 0.06));
    }
  }
  // denti di drago all'uscita del canalone
  for (const x of [-7, -4.5, 4.5, 7]) put('roadblock', x, 26 + Math.abs(x) * 0.2);

  // --- spiaggia
  for (let x = -70; x < 70; x += 4) {
    if (Math.abs(x + 2) < 8) continue; // l'uscita del canalone resta aperta
    put('seawall', x, 41.2, 0, 0);
  }
  for (let z = 47; z <= 63; z += 5) {
    for (let x = -68; x <= 68; x += 7) {
      const jx = x + rng.range(-2, 2) + (z % 2) * 3.5;
      const jz = z + rng.range(-1.2, 1.2);
      const r = rng.next();
      if (r < 0.55) put('hedgehog', jx, jz, rng.range(0, Math.PI * 2), -0.1);
      else if (r < 0.75) put('stake', jx, jz, rng.range(-0.3, 0.3));
      else if (r < 0.85) put('crater', jx, jz, rng.range(0, 6), -0.05);
    }
  }
  put('landing_craft', -34, 66, Math.PI + 0.15, -0.35);
  put('landing_craft', 6, 67, Math.PI - 0.1, -0.4);
  put('landing_craft', 42, 65.5, Math.PI + 0.3, -0.3);
  put('tank_wreck', 20, 52, 0.6);
  put('tank_wreck', -55, 50, -0.4);
  smoke.push({ x: 20, y: ground(20, 52) + 2, z: 52 }, { x: 6, y: 1.5, z: 67 });

  // --- villaggio: carro all'incrocio, camion, barricate, pali
  put('tank_wreck', -8, -9, 0.9);
  put('lorry_wreck', 24, -8.7, Math.PI * 0.03);
  put('lorry', -1.65, 5.2, Math.PI / 2 + 0.09);
  put('lorry', -45, -8, Math.PI - 0.06);
  for (const [x, z, ry] of [[3.5, -4, 0], [-3.5, -4, 0], [14.8, -9, Math.PI / 2], [-14.8, -7, Math.PI / 2]] as const) put('sandbags', x, z, ry);
  for (const d of defs) {
    if (d.kind !== 'house' || d.damage < 2 || !rng.chance(0.6)) continue;
    const r = buildingRect(d);
    const fx = Math.sin(d.rot);
    const fz = Math.cos(d.rot);
    put('loose_stone', (r.x0 + r.x1) / 2 + fx * ((r.x1 - r.x0) / 2 + 1.8), (r.z0 + r.z1) / 2 + fz * ((r.z1 - r.z0) / 2 + 1.8), rng.range(0, 3));
  }
  // crateri sulle strade e alberi negli spazi liberi del paese
  for (const [x, z] of [[0, -55], [-40, -8], [36, -9], [0, 30], [-20, -60]] as const) put('crater', x, z, rng.range(0, 6), -0.05);
  const occupied = [...taken, ...ROADS, ...FIELDS];
  for (let x = -68; x <= 68; x += 8) {
    for (let z = -68; z <= 12; z += 8) {
      const px = x + rng.range(-2.5, 2.5);
      const pz = z + rng.range(-2.5, 2.5);
      if (occupied.some((o) => overlaps(o, { x0: px, x1: px, z0: pz, z1: pz }, 3))) continue;
      if (!rng.chance(0.35)) continue;
      put(rng.chance(0.5) ? 'apple_tree' : 'cypress', px, pz, rng.range(0, 6));
    }
  }

  addCoast(placements, terrain);
  addStreets(placements, terrain, FIELDS);
  const supplies = townSupplies(terrain, defs);
  for(const {pos,yaw} of supplies) placements.push({m:'chest44',...pos,ry:yaw});

  // --- partenze: spiaggia, piazza, campi, retro del paese
  const spawn = (x: number, z: number, yaw: number): SpawnPoint => ({ pos: { x, y: ground(x, z) + 0.15, z }, yaw });
  const spawns = [
    spawn(-2, 54, 0),
    spawn(.3, 12.35, 0),
    spawn(-40, 54, 0.1),
    spawn(38, 54, -0.1),
    spawn(0, -16, Math.PI),
    spawn(-56, 6, -Math.PI / 2),
    spawn(56, 6, Math.PI / 2),
    spawn(0, -66, Math.PI),
  ];

  // --- confini invisibili (a sud il mare: si può entrare in acqua fino al confine)
  const wall = (x: number, z: number, sx: number, sz: number): BoxDef => ({ pos: { x, y: 10, z }, size: { x: sx, y: 60, z: sz }, color: 0, invisible: true });
  const boxes = [
    wall(HALF + 0.5, 0, 1, 2 * HALF + 2),
    wall(-HALF - 0.5, 0, 1, 2 * HALF + 2),
    wall(0, HALF + 0.5, 2 * HALF + 2, 1),
    wall(0, -HALF - 0.5, 2 * HALF + 2, 1),
  ];

  return {
    name: 'Normandia',
    spawn: spawns[0]!.pos,
    spawnYaw: spawns[0]!.yaw,
    spawns,
    boxes,
    placements,
    modules: { ...(modules as Record<string, ModuleInfo>), ...coastModules, ...townModules },
    supplies,
    terrain,
    smoke,
    buildings: defs,
  };
}
