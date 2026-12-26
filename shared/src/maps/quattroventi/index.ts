/**
 * QUATTROVENTI come mappa del gioco: pezzi, soffi di vento, lava, raccolte.
 * I pezzi si modellano in Blender (tools/blender/quattroventi/pezzi.py), qui si decide dove stanno.
 */
import colliders from './pezzi.colliders.json' with { type: 'json' };
import type { Vec3 } from '../../math.js';
import { Rng } from '../borgo/rng.js';
import type { NavProbe } from '../../br/navgrid.js';
import type { MapDef, ModuleInfo, Placement } from '../mapDef.js';
import { PLAZA_R, edgeRadius, inside, islandHeight, rampPoints, windAt, type Wind } from './island.js';

export * from './island.js';

/** Bocca di vento: chi ci passa sopra parte con questa velocità. */
export interface Jet {
  pos: Vec3;
  r: number;
  vel: Vec3;
}
/** Lava: un disco, o una striscia da `a` a `b`. `y` è la quota della superficie. */
export interface Lava {
  a: { x: number; z: number };
  b: { x: number; z: number };
  r: number;
  y: number;
}
export interface Pickup {
  pos: Vec3;
  kind: 'vita' | 'granate';
}
export interface ArenaDef {
  jets: Jet[];
  lava: Lava[];
  pickups: Pickup[];
  water: { x: number; z: number; r: number; y: number }[];
  /** cima della torre: lì gira il segnavento */
  top: Vec3;
}

/** Velocità per volare da un punto all'altro passando per una quota massima (stessa gravità del gioco). */
export function jetTo(from: Vec3, to: Vec3, apex: number, gravity = 24): Vec3 {
  const up = Math.max(apex, from.y + 1, to.y + 1), vy = Math.sqrt(2 * gravity * (up - from.y));
  const t = vy / gravity + Math.sqrt((2 * (up - to.y)) / gravity);
  return { x: (to.x - from.x) / t, y: vy, z: (to.z - from.z) / t };
}

/** Distanza da una striscia di lava (0 = al centro). */
export function lavaDistance(l: Lava, x: number, z: number): number {
  const dx = l.b.x - l.a.x, dz = l.b.z - l.a.z, L2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - l.a.x) * dx + (z - l.a.z) * dz) / L2));
  return Math.hypot(x - l.a.x - dx * t, z - l.a.z - dz * t);
}
export const inLava = (lava: readonly Lava[], p: Vec3): Lava | undefined => lava.find((l) => p.y < l.y + 0.2 && p.y > l.y - 3 && lavaDistance(l, p.x, p.z) < l.r);

const at = (x: number, z: number, dy = 0): Vec3 => ({ x, y: islandHeight(x, z) + dy, z });
const Q = Math.PI / 2;

export function buildQuattroventi(): MapDef & { arena: ArenaDef } {
  const rng = new Rng(8204);
  const placements: Placement[] = [];
  /** cerchi già occupati: la vegetazione li evita */
  const busy: [number, number, number][] = rampPoints();
  const put = (m: string, x: number, z: number, ry = 0, dy = 0, free = 2) => {
    placements.push({ m, x, y: islandHeight(x, z) + dy, z, ry });
    busy.push([x, z, free]);
  };

  // --- la Rosa
  put('torre', 0, 0, 0, 0, 6);
  for (let i = 0; i < 4; i++) for (const d of [-0.3, 0.3]) {
    const a = Math.PI / 4 + i * Q + d;
    put('muretto', Math.cos(a) * 10.6, Math.sin(a) * 10.6, Q - a);
  }
  for (const [m, x, z, ry] of [['stendardo_n', 0, -1, 0], ['stendardo_e', 1, 0, Q], ['stendardo_s', 0, 1, 0], ['stendardo_o', -1, 0, Q]] as const)
    for (const s of [-1, 1]) put(m, x * 14.2 + (x ? 0 : s * 3.4), z * 14.2 + (z ? 0 : s * 3.4), ry, 0, 1.5);

  // --- Tramontana
  put('arco_ghiaccio', 0, -39.5, Q, -0.2, 5); put('rifugio', -13.5, -41.5, 0.12, 0, 4.5); put('rifugio', 25, -31, -0.55, -0.1, 4.5);
  for (const [x, z, ry] of [[-9, -25.5, 0.4], [10.5, -26, 2.1], [-24.5, -29, 1], [21, -39, 0.2], [-7, -46, 3]] as const) put('guglia', x, z, ry, -0.1, 3);
  for (const [x, z, ry] of [[-6, -33.6, 0], [5.5, -33.4, 0.1], [12, -37.5, 1.2], [-5.5, -17.8, 0.3], [8.5, -17.6, -0.35], [-13, -19.5, 0.7], [15.5, -25, 1.3], [-18.5, -39, 1.4]] as const) put('cumulo', x, z, ry);
  for (const [x, z, ry] of [[7.5, -41, 0.3], [8.9, -41.6, 0.9], [-1.5, -26, 0.2]] as const) put('cassa_n', x, z, ry);
  put('cassa_n', 8.1, -41.2, 0.5, 1.2);

  // --- Scirocco
  put('casa', -10.5, 20.5, 0.18, -0.05, 5.5); put('casa', 11.5, 21.5, Math.PI - 0.1, -0.05, 5.5);
  placements.push({ m: 'ponte', x: -0.5, y: 6.05, z: 30.8, ry: 0 });
  put('tenda', -15.5, 31.5, 0.3, 0, 3); put('tenda', 16, 34, 2.7, 0, 3);
  for (const [x, z, ry] of [[-30, 36.2, 0], [28, 31, 1.7], [6, 40.5, 3], [-7, 39.5, 0.7]] as const) put('pinnacolo', x, z, ry, -0.2, 3);
  for (const [x, z, ry] of [[-10.8, 27, 0.4], [9.4, 28.4, 2], [-5.6, 17.6, 0], [15.4, 16.4, 1], [3, 45, 0.6]] as const) put('anfore', x, z, ry);
  for (const [x, z, ry] of [[-18.5, 34, 0.4], [19.8, 32.4, 1.2], [-3.4, 45.2, 0.1], [25.6, 28.5, 0.8]] as const) put('cassa_s', x, z, ry);
  put('cassa_s', 19.6, 33.8, 0.3); put('cassa_s', 19.7, 33.1, 0.9, 1.2);

  // --- Ponente
  put('tempio', -33, 0, 0, 0, 10); put('volto', -18.6, 4.6, Q, 0, 3); put('volto', -40, 21.5, 2.2, 0, 3);
  put('grande_albero', -20.5, 12.8, 0.4, 0, 5); put('grande_albero', -29, -18.5, -0.9, 0, 5);
  for (const [x, z, ry] of [[-17.2, -3.6, 1.2], [-25.5, -10.5, 0.3], [-29.5, 13.8, -0.2], [-38, 15.4, 0.2], [-36, 23.6, 0], [-39, -14.5, 0.9], [-45, 5, 1.5]] as const) put('rovina', x, z, ry, -0.05);
  for (const [x, z, ry] of [[-23.4, 6.8, 0.2], [-33, 18, 0.5], [-24.5, -5.4, 0.8]] as const) put('cassa_o', x, z, ry);

  // --- Levante
  put('fucina', 20.3, -1.2, -Q, -0.1, 5.5);
  placements.push({ m: 'passerella', x: 32.9, y: 1.35, z: 27.3, ry: 0.363 });
  for (const [x, z, ry] of [[22.5, -16.5, 0.3], [22, 15, 1.6], [47, 3.5, 0.9], [44.5, -9, 2.2], [17.6, 8, 0.8], [35, -21, 0.2], [42.5, 16, 1]] as const) put('basalto', x, z, ry, -0.15, 3);
  for (const [x, z, ry] of [[31, -20, 0.5], [18.4, 19.4, 1.1], [40.5, 11.6, 2.6]] as const) put('container', x, z, ry, 0, 3.4);
  for (const [x, z, ry] of [[45.4, 0, 0], [30.2, 1.6, 1], [39, -11.4, 0], [17.4, -9.2, 0.5], [36.5, 17.5, 2]] as const) put('cristalli', x, z, ry, -0.05, 1.8);
  for (const [x, z, ry] of [[25.6, 0.4, 0.2], [36.5, -11.8, 0.7], [36, 12, 1], [16.6, 4.4, 0.4]] as const) put('cassa_e', x, z, ry);

  // --- soffi: dalla piazza alla torre, dalla torre ai quattro venti, dai venti alla torre, e lungo il bordo
  const jets: Jet[] = [];
  const jet = (from: Vec3, to: Vec3, apex: number) => {
    jets.push({ pos: from, r: 1.35, vel: jetTo(from, to, apex) });
    placements.push({ m: 'soffio', x: from.x, y: from.y, z: from.z, ry: 0 });
    busy.push([from.x, from.z, 2.4]);
  };
  const deck = 8.03;
  const far: [Wind, Vec3][] = [['tramontana', at(0, -34.5)], ['levante', { x: 30.3, y: 9.1, z: 0 }], ['scirocco', { x: -0.5, y: 5.8, z: 30.8 }], ['ponente', { x: -30.2, y: islandHeight(-33, 0) + 6.3, z: 0 }]];
  const dir: Record<Wind, [number, number]> = { tramontana: [0, -1], levante: [1, 0], scirocco: [0, 1], ponente: [-1, 0] };
  for (const [w, to] of far) {
    const [dx, dz] = dir[w];
    jet(at(dx * 8.6, dz * 8.6), { x: dx * 2.7, y: deck, z: dz * 2.7 }, 10.4);
    jet({ x: dx * 4.05, y: deck, z: dz * 4.05 }, to, 14);
  }
  // ritorno: si parte guardando la torre
  for (const p of [at(4, -32.4), at(-7.6, 33.5), at(30.6, -3.4)]) jet(p, { x: 0, y: deck, z: 0 }, 14.5);
  jet(at(-22.8, -2.2), { x: -2.2, y: deck, z: 0 }, 13);
  // alberi giganti
  // (il lato senza ringhiera della piattaforma è quello verso cui guarda l'albero)
  for (const [x, z, ry] of [[-20.5, 12.8, 0.4], [-29, -18.5, -0.9]] as const) {
    const dx = Math.cos(ry), dz = -Math.sin(ry), y = islandHeight(x, z);
    jet(at(x + dx * 5.7, z + dz * 5.7), { x: x + dx * 2.3, y: y + 6.05, z: z + dz * 2.3 }, y + 8.9);
  }
  // angoli: si gira attorno all'isola volando
  for (const [x, z, to] of [[28, -36, at(39, -5.6)], [39.5, 21.5, at(16, 34)], [-24, 38, at(-35, 19.5)], [-38, -26, at(-16.5, -37)]] as const) jet(at(x, z), to, 16);

  const lava: Lava[] = [
    { a: { x: 37, z: 0 }, b: { x: 37, z: 0 }, r: 5.7, y: 7.5 },
    { a: { x: 31, z: 22.5 }, b: { x: 34.7, z: 32.2 }, r: 2.7, y: 0.35 },
  ];
  const water = [{ x: -19.5, z: -9.5, r: 6.6, y: 0.12 }];

  // --- vegetazione e sassi: dove c'è posto, ognuno nel suo clima, lontano dai passaggi
  const GROW: Record<Wind, [string, number, number][]> = {
    tramontana: [['abete', 26, 1.7], ['masso_n', 9, 2]],
    scirocco: [['palma', 11, 1.8], ['cactus', 14, 1.4], ['masso_s', 9, 2]],
    ponente: [['bambu', 16, 1.4], ['felce', 46, 0.8], ['fiorone', 26, 0.8], ['masso_o', 7, 2]],
    levante: [['masso_e', 12, 2], ['cristalli', 7, 1.6]],
  };
  for (const [w, list] of Object.entries(GROW) as [Wind, [string, number, number][]][]) for (const [m, n, r] of list) {
    const soft = m === 'felce' || m === 'fiorone';
    for (let i = 0, k = 0; k < n && i < n * 60; i++) {
      const a = rng.range(0, Math.PI * 2), d = Math.sqrt(rng.range(0.11, 1)) * 49, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (windAt(x, z) !== w || d < PLAZA_R + 3.5 || !inside(x, z, 1.6)) continue;
      const h = islandHeight(x, z), slope = Math.max(...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([p, q]) => Math.abs(islandHeight(x + p!, z + q!) - h)));
      if (slope > 0.42 || busy.some(([bx, bz, br]) => Math.hypot(bx - x, bz - z) < br + r)) continue;
      if (lava.some((l) => lavaDistance(l, x, z) < l.r + 1.5) || water.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 0.4)) continue;
      // i piedi delle rampe e le vie dritte verso la torre restano libere
      if (!soft && Math.min(Math.abs(x), Math.abs(z)) < 3) continue;
      placements.push({ m, x, y: h - 0.05, z, ry: rng.range(0, Math.PI * 2) });
      if (!soft) busy.push([x, z, r + 0.8]);
      k++;
    }
  }
  // isolotti lontani, solo da guardare
  for (const [m, a, d, y] of [['isolotto_n', -1.9, 92, 6], ['isolotto_n', -1.1, 125, -14], ['isolotto_e', -0.35, 98, 12], ['isolotto_e', 0.45, 130, -8], ['isolotto_s', 1.25, 95, -4], ['isolotto_s', 1.95, 128, 16], ['isolotto_o', 2.8, 94, 10], ['isolotto_o', 3.6, 126, -10]] as const)
    placements.push({ m, x: Math.cos(a) * d, y, z: Math.sin(a) * d, ry: a * 3 });

  const pick = (kind: Pickup['kind'], x: number, z: number, y?: number): Pickup => ({ kind, pos: { x, y: y ?? islandHeight(x, z), z } });
  const pickups = [
    pick('vita', 0, -21.5), pick('vita', -17, 28), pick('vita', -33, 3.4, islandHeight(-33, 3.4) + 5.5), pick('vita', 43.6, -5.5), pick('vita', 1.9, 1.9, deck),
    pick('granate', -1.9, -1.9, deck), pick('granate', 15.5, 29), pick('granate', 24.5, -7.4), pick('granate', -34, 21.5), pick('granate', -12, -37),
  ];
  return {
    name: 'Quattroventi',
    spawn: at(0, 11), spawnYaw: 0,
    boxes: [],
    placements,
    modules: colliders as Record<string, ModuleInfo>,
    terrain: { half: 56, height: islandHeight, paved: (x, z) => (Math.hypot(x, z) < PLAZA_R + 1 ? 1 : 0), sand: (x, z) => (windAt(x, z) === 'scirocco' || windAt(x, z) === 'tramontana' ? 1 : 0) },
    arena: { jets, lava, pickups, water, top: { x: 0, y: 10.7, z: 0 } },
  };
}

/** Per la griglia dei bot: sulla lava non si cammina. */
export function avoidLava(probe: NavProbe, lava: readonly Lava[]): NavProbe {
  return {
    ...probe,
    ground: (x, z) => {
      // l'ultimo metro e mezzo prima del vuoto non fa parte dei percorsi
      if (Math.hypot(x, z) > edgeRadius(Math.atan2(z, x)) - 1.2) return null;
      const y = probe.ground(x, z);
      return y !== null && lava.some((l) => y < l.y + 0.4 && lavaDistance(l, x, z) < l.r + 0.7) ? null : y;
    },
  };
}
