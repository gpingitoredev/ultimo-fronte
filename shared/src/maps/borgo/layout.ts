/**
 * Pianta del borgo (150 x 150 m), generata in modo riproducibile da un seme.
 *
 *   - piazza al centro con fontana, chiesa a nord e campanile accanto;
 *   - via principale est-ovest, via verso sud, vicoli nord-sud;
 *   - case a schiera lungo le strade, con vicoli di 3 m tra una e l'altra;
 *   - orti con ulivi e cipressi negli spazi liberi;
 *   - macerie, sacchi di sabbia, camion abbandonati.
 *
 * Il risultato è un MapDef: lo usano sia la grafica sia la fisica.
 */
import modules from './modules.colliders.json' with { type: 'json' };
import type { BoxDef, MapDef, ModuleInfo, Placement, SpawnPoint } from '../mapDef.js';
import type { Vec3 } from '../../math.js';
import { buildingRect, generateBuilding, type BuildingDef } from './building.js';
import { Rng } from './rng.js';
import { Terrain, type Pad, type Rect } from './terrain.js';

const HALF = 75;
const LIMIT = 71; // gli edifici restano dentro questo quadrato
const SEED = 1944;

/** Colori dell'intonaco: ocra, rosati, crema, pietra. */
const TINTS = [0xf0cf9a, 0xe8b88e, 0xf3e4c4, 0xe9d6a2, 0xe6b9a6, 0xd9d0bd, 0xf2d7b0, 0xdcc6a0];

const PIAZZA: Rect = { x0: -12, z0: -12, x1: 12, z1: 12 };
const STREETS: Rect[] = [
  PIAZZA,
  { x0: -HALF, z0: -3, x1: HALF, z1: 3 }, // via principale est-ovest
  { x0: -3, z0: 12, x1: 3, z1: HALF }, // via verso sud
  { x0: 22.5, z0: -HALF, x1: 25.5, z1: -3 }, // vicolo nord-est
  { x0: -37.5, z0: -HALF, x1: -34.5, z1: HALF }, // vicolo ovest
  { x0: 43.5, z0: 3, x1: 46.5, z1: HALF }, // vicolo sud-est
];

const overlaps = (a: Rect, b: Rect, margin = 0) =>
  a.x0 < b.x1 + margin && a.x1 > b.x0 - margin && a.z0 < b.z1 + margin && a.z1 > b.z0 - margin;

interface Candidate {
  rect: Rect;
  rot: number;
}

/** Origine locale dell'edificio dato il rettangolo nel mondo e il verso della facciata. */
function originFor(rect: Rect, rot: number): { ox: number; oz: number } {
  const r = ((Math.round(rot / (Math.PI / 2)) % 4) + 4) % 4;
  if (r === 0) return { ox: rect.x0, oz: rect.z0 };
  if (r === 2) return { ox: rect.x1, oz: rect.z1 };
  if (r === 1) return { ox: rect.x0, oz: rect.z1 };
  return { ox: rect.x1, oz: rect.z0 };
}

export type BorgoMap = MapDef & { buildings: BuildingDef[] };

export function buildBorgo(): BorgoMap {
  const rng = new Rng(SEED);
  const raw = new Terrain(HALF);
  const defs: BuildingDef[] = [];
  const taken: Rect[] = [];

  const tryAdd = (cand: Candidate, w: number, d: number, extra: Partial<BuildingDef> = {}): boolean => {
    const r = cand.rect;
    if (r.x0 < -LIMIT || r.x1 > LIMIT || r.z0 < -LIMIT || r.z1 > LIMIT) return false;
    if (taken.some((t) => overlaps(t, r, 3))) return false;
    if (STREETS.some((s) => overlaps(s, r, 0.9))) return false;
    const { ox, oz } = originFor(r, cand.rot);
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    const roll = rng.next();
    const damage = (roll < 0.2 ? 0 : roll < 0.58 ? 1 : roll < 0.86 ? 2 : 3) as BuildingDef['damage'];
    const floors = w >= 3 && rng.chance(0.35) ? 3 : rng.chance(0.12) ? 1 : 2;
    const def: BuildingDef = {
      kind: 'house',
      ox,
      oz,
      rot: cand.rot,
      w,
      d,
      floors,
      damage,
      seed: rng.int(1, 1e9),
      tint: rng.pick(TINTS),
      base: Math.round(raw.raw(cx, cz) * 20) / 20,
      ...extra,
    };
    // controllo: il rettangolo calcolato dal generatore coincide con quello voluto
    const br = buildingRect(def);
    if (Math.abs(br.x0 - r.x0) > 1e-6 || Math.abs(br.z1 - r.z1) > 1e-6) throw new Error('origine edificio errata');
    defs.push(def);
    taken.push(r);
    return true;
  };

  // --- edifici speciali
  tryAdd({ rect: { x0: -9, z0: -27, x1: 9, z1: -15 }, rot: 0 }, 6, 4, { kind: 'church', floors: 2, damage: 2, tint: 0xeadfc8 });
  tryAdd({ rect: { x0: 12, z0: -27, x1: 18, z1: -21 }, rot: 0 }, 2, 2, { kind: 'tower', floors: 6, damage: 0, tint: 0xe2d2b0 });

  // --- case a schiera lungo ogni lato delle strade
  const SIDEWALK = 1.5;
  for (const s of STREETS) {
    const alongX = s.x1 - s.x0 >= s.z1 - s.z0 || s === PIAZZA;
    const sides: { rot: number; build: (cursor: number, W: number, D: number) => Rect }[] = [];
    if (alongX || s === PIAZZA) {
      sides.push({ rot: 0, build: (c, W, D) => ({ x0: c, x1: c + W, z0: s.z0 - SIDEWALK - D, z1: s.z0 - SIDEWALK }) });
      sides.push({ rot: Math.PI, build: (c, W, D) => ({ x0: c, x1: c + W, z0: s.z1 + SIDEWALK, z1: s.z1 + SIDEWALK + D }) });
    }
    if (!alongX || s === PIAZZA) {
      sides.push({ rot: Math.PI / 2, build: (c, W, D) => ({ x0: s.x0 - SIDEWALK - D, x1: s.x0 - SIDEWALK, z0: c, z1: c + W }) });
      sides.push({ rot: -Math.PI / 2, build: (c, W, D) => ({ x0: s.x1 + SIDEWALK, x1: s.x1 + SIDEWALK + D, z0: c, z1: c + W }) });
    }
    for (const side of sides) {
      const horizontal = side.rot === 0 || side.rot === Math.PI;
      const from = horizontal ? s.x0 : s.z0;
      const to = horizontal ? s.x1 : s.z1;
      let cursor = from + rng.range(0, 3);
      while (cursor < to) {
        const w = rng.chance(0.55) ? 2 : 3;
        const d = rng.chance(0.18) ? 4 : 2;
        const W = w * 3;
        if (cursor + W > to + 1) break;
        const ok = tryAdd({ rect: side.build(cursor, W, d * 3), rot: side.rot }, w, d);
        // lascia ogni tanto uno spazio più largo (orti, slarghi)
        cursor += ok ? W + 3 + (rng.chance(0.2) ? 6 : 0) : 3;
      }
    }
  }

  // --- terreno con le piazzole degli edifici
  const pads: Pad[] = defs.map((d) => ({ ...buildingRect(d), height: d.base }));
  const terrain = new Terrain(HALF, pads, STREETS);
  const ground = (x: number, z: number) => terrain.height(x, z);

  // --- moduli degli edifici
  const placements: Placement[] = [];
  const smoke: Vec3[] = [];
  for (const d of defs) {
    const res = generateBuilding(d);
    placements.push(...res.placements);
    smoke.push(...res.smoke);
  }

  // --- oggetti
  const put = (m: string, x: number, z: number, ry = 0) => placements.push({ m, x, y: ground(x, z), z, ry });
  put('fountain', 0, 0);
  // barricate all'ingresso della piazza
  for (const [x, z, ry] of [
    [13.5, -1.2, Math.PI / 2], [13.5, 1.4, Math.PI / 2], [-13.5, 1.2, Math.PI / 2], [-13.5, -1.4, Math.PI / 2],
    [-1.3, 13.5, 0], [1.4, 13.5, 0],
  ] as const) put('sandbags', x, z, ry + rng.range(-0.15, 0.15));
  put('sandbags_nest', 7.5, -8, 0.6);
  put('sandbags_nest', -8, 8.5, 3.6);
  put('sandbags', 30, -1.6, 0.05);
  put('sandbags', -52, 1.5, Math.PI + 0.1);
  // veicoli abbandonati
  put('truck', 36, 0.6, 0.08);
  put('truck_burnt', -26, -0.9, Math.PI - 0.25);
  put('truck_burnt', 0.6, 42, Math.PI / 2 + 0.15);
  put('cart', 55, -1.8, 0.3);
  put('cart', -1.6, 26, 1.4);

  // macerie davanti agli edifici più colpiti, casse e barili qua e là
  for (const d of defs) {
    if (d.kind !== 'house') continue;
    const r = buildingRect(d);
    const fx = Math.sin(d.rot);
    const fz = Math.cos(d.rot);
    const cx = (r.x0 + r.x1) / 2 + fx * ((r.x1 - r.x0) / 2 + 1.8);
    const cz = (r.z0 + r.z1) / 2 + fz * ((r.z1 - r.z0) / 2 + 1.8);
    const along = rng.range(-2, 2);
    const ax = cx + fz * along;
    const az = cz - fx * along;
    if (d.damage >= 2 && rng.chance(0.7)) put(rng.chance(0.4) ? 'rubble_pile' : 'rubble_small', ax, az, rng.range(0, 3));
    else if (rng.chance(0.25)) put(rng.pick(['crate', 'barrel', 'crate_small']), ax, az, rng.range(0, 3));
  }

  // alberi negli spazi liberi (non su strade né vicino alle case)
  const occupied = [...taken, ...STREETS];
  for (let x = -70; x <= 70; x += 7) {
    for (let z = -70; z <= 70; z += 7) {
      const px = x + rng.range(-2.5, 2.5);
      const pz = z + rng.range(-2.5, 2.5);
      const p = { x0: px, x1: px, z0: pz, z1: pz };
      if (occupied.some((o) => overlaps(o, p, 3))) continue;
      if (!rng.chance(0.42)) continue;
      put(rng.chance(0.6) ? 'olive' : 'cypress', px, pz, rng.range(0, Math.PI * 2));
    }
  }

  // --- punti di partenza (in piazza e in fondo alle strade)
  const spawn = (x: number, z: number, yaw: number): SpawnPoint => ({ pos: { x, y: ground(x, z) + 0.1, z }, yaw });
  const spawns = [
    spawn(-10.5, 0.3, Math.PI / 2), // in piazza, guardando la via verso ovest
    spawn(-5, 6, Math.PI * 0.25),
    spawn(5, 6, -Math.PI * 0.25),
    spawn(-60, 0, -Math.PI / 2),
    spawn(60, 0, Math.PI / 2),
    spawn(0, 60, 0),
    spawn(24, -60, Math.PI),
  ];

  // --- confini invisibili
  const wall = (x: number, z: number, sx: number, sz: number): BoxDef => ({
    pos: { x, y: 10, z },
    size: { x: sx, y: 60, z: sz },
    color: 0,
    invisible: true,
  });
  const boxes = [
    wall(HALF + 0.5, 0, 1, 2 * HALF + 2),
    wall(-HALF - 0.5, 0, 1, 2 * HALF + 2),
    wall(0, HALF + 0.5, 2 * HALF + 2, 1),
    wall(0, -HALF - 0.5, 2 * HALF + 2, 1),
  ];

  return {
    name: 'Borgo',
    spawn: spawns[0]!.pos,
    spawnYaw: spawns[0]!.yaw,
    spawns,
    boxes,
    placements,
    modules: modules as Record<string, ModuleInfo>,
    terrain,
    smoke,
    buildings: defs,
  };
}

/** Statistiche utili per i test e per il debug. */
export function borgoStats(map: MapDef) {
  const counts = new Map<string, number>();
  for (const p of map.placements ?? []) counts.set(p.m, (counts.get(p.m) ?? 0) + 1);
  return counts;
}
