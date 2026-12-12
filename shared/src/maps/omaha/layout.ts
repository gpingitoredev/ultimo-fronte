/**
 * Mappa "Dog Green", Omaha Beach, 6 giugno 1944: la missione 1.
 *
 * Orientamento vero: il mare è a NORD (-Z), si sbarca andando verso sud (+Z); la gola di
 * Vierville (D-1) è a ovest (-X), il fumo e la salita della squadra a est (+X).
 * Dati dallo storico ufficiale "Omaha Beachhead"; le distanze sono accorciate circa della metà.
 *
 *   z -175 … -150  mare basso (si sbarca con l'acqua al petto)
 *   z -150 …  -12  sabbia quasi piatta, con due canaletti paralleli alla riva
 *                  prima fila: cancelli di ferro · seconda: tronchi e rampe minate · terza: ricci
 *   z  -12 …    0  banco di ciottoli, poi il muro (pietra a ovest, legno a est) col filo spinato
 *   z    1 …    9  strada del lungomare
 *   z    9 …   62  piana: ville distrutte, erba alta, zone di palude
 *   z   62 …  118  scarpata, alta circa 30 m, con pieghe che riparano
 *   z  118 …  165  altopiano: trincee sul bordo, cartelli delle mine, campi
 */
import type { Placement, SmokeSource } from '../mapDef.js';
import { Rng } from '../borgo/rng.js';
import { fbm } from '../borgo/terrain.js';

/** tratto di muro (4 m) in cui si apre il varco */
export const BREACH_X = 28;

export const OMAHA = {
  x0: -100, x1: 100, z0: -175, z1: 165,
  sea: 0,
  /** centro della gola */
  drawX: -62,
  /** dove sale la squadra */
  climbX: 52,
  wallTop: 4.5,
};

const SEED = 6644;
const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Trincee: linee spezzate [x, z]. Il terreno è scavato lungo queste linee. */
export const TRENCHES: [number, number][][] = [
  // sopra la gola (lato est): il caposaldo più forte
  [[-46, 118], [-38, 116], [-33, 120], [-24, 117], [-18, 121], [-8, 118]],
  [[-33, 120], [-31, 130], [-36, 138]],
  // sul bordo verso est: poco presidiate
  [[22, 121], [31, 118], [36, 122], [47, 119], [55, 123], [66, 120], [74, 123]],
  [[47, 119], [49, 131], [44, 140]],
];
/** Buche di granata [x, z, raggio]: scavate nel terreno, riparano chi si butta giù. */
export const CRATERS: readonly (readonly [number, number, number])[] = [
  [-60, -70, 2.6], [-38, -83, 2.2], [-12, -50, 2.9], [20, -78, 2.4], [33, -55, 2.7], [58, -72, 2.3], [-72, -34, 2.8], [48, -27, 2.6], [80, -84, 2.2],
  [-4, -98, 2.3], [7, -34, 2.5], [-27, -42, 2.4], [70, -24, 2.8], [-48, -20, 2.4], [26, -20, 2.2], [-86, -58, 2.5], [90, -50, 2.4],
  [-20, 42, 3.2], [9, 47, 2.8], [36, 44, 3.4], [47, 52, 2.6], [61, 38, 3], [-40, 49, 2.8], [58, 101, 2.4], [32, 92, 2.6], [12, 110, 2.8], [44, 127, 3.2], [-12, 134, 3.4], [72, 139, 3],
];
function crater(x: number, z: number): number {
  let h = 0;
  for (const [cx, cz, r] of CRATERS) {
    const d = Math.hypot(x - cx, z - cz) / r;
    if (d < 1.7) h += d < 1 ? -0.36 * r * (1 - d * d) + 0.3 * d * d * d : 0.3 * (1 - smooth(1, 1.7, d));
  }
  return h;
}

const TRENCH_HALF = 0.95;
const TRENCH_DEPTH = 1.45;

function toSegment(x: number, z: number, a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
export function trenchDistance(x: number, z: number): number {
  let d = Infinity;
  for (const line of TRENCHES) for (let i = 1; i < line.length; i++) d = Math.min(d, toSegment(x, z, line[i - 1]!, line[i]!));
  return d;
}

/** Canaletto scavato dalla marea: profondo fino a 0,9 m, unico riparo naturale sulla sabbia. */
function runnel(x: number, z: number, at: number, width: number, depth: number): number {
  const c = at + 5 * Math.sin(x * 0.045 + at) + 2.5 * Math.sin(x * 0.13);
  const k = Math.max(0, 1 - Math.abs(z - c) / width);
  // ogni tanto si interrompe: ci si può passare anche in piedi
  return -depth * k * k * (3 - 2 * k) * smooth(-0.55, 0.1, Math.sin(x * 0.07 + at * 1.7));
}

export function omahaHeight(x: number, z: number): number {
  const { drawX, climbX } = OMAHA;
  if (z < -12) {
    // sabbia e fondale: pendenza di un centimetro e mezzo al metro
    let h = mix(0, 2.05, (z + 150) / 138);
    // davanti alle rampe l'acqua arriva al petto
    h -= 1.25 * smooth(-147, -154, z);
    h += (fbm(x / 14, z / 9, 3, SEED) - 0.5) * 0.22;
    return h + crater(x, z) + runnel(x, z, -62, 6.5, 0.95) + runnel(x, z, -104, 7.5, 0.85);
  }
  // ciottoli fino al piede del muro
  if (z < 0) return mix(2.05, 3.55, smooth(-12, -1, z)) + (fbm(x / 3, z / 3, 2, SEED + 1) - 0.5) * 0.2;

  const draw = 1 - smooth(6, 19, Math.abs(x - drawX));
  const flat = mix(4.3, 3.7, smooth(9, 50, z)) + (z > 9 ? (fbm(x / 12, z / 12, 3, SEED + 2) - 0.5) * 0.9 * smooth(9, 16, z) : 0);
  // scarpata: il piede ondeggia, e più a ovest diventa quasi una parete
  const foot = 62 + 5 * Math.sin(x * 0.06) - 6 * smooth(-74, -100, x);
  const top = 118 + 3 * Math.sin(x * 0.043 + 1) - 14 * smooth(-74, -100, x);
  const plateau = 31.5 + (fbm(x / 38, z / 38, 3, SEED + 3) - 0.5) * 3;
  const t = Math.max(0, Math.min(1, (z - foot) / (top - foot)));
  // profilo: ripido in basso, un ripiano a metà, poi di nuovo ripido
  const prof = 0.52 * smooth(0, 0.46, t) + 0.48 * smooth(0.5, 1, t);
  let h = mix(flat, plateau, prof);
  if (t > 0 && t < 1) {
    // pieghe verticali del pendio: chi sale dentro è al riparo dal tiro radente
    const folds = fbm(x / 8, z / 26, 3, SEED + 4) - 0.5;
    h += folds * 6.5 * Math.sin(Math.PI * t);
    const gully = Math.max(0, 1 - Math.abs(x - climbX - 5 * Math.sin(z * 0.07)) / 8);
    h -= 2.6 * gully * gully * Math.sin(Math.PI * t);
  }
  // la gola: una strada che sale piano tra due spalle
  const road = mix(4.3, 25.5, smooth(12, 172, z)) + (fbm(x / 9, z / 9, 2, SEED + 5) - 0.5) * 0.4;
  h = mix(h, Math.min(h, road), draw);
  h += crater(x, z);
  const d = trenchDistance(x, z);
  if (d < TRENCH_HALF + 0.75) h -= TRENCH_DEPTH * (1 - smooth(TRENCH_HALF - 0.25, TRENCH_HALF + 0.75, d));
  return h;
}

/** Che cosa si calpesta, per colori e suoni. */
export type OmahaSurface = 'sand' | 'shingle' | 'road' | 'grass' | 'marsh' | 'dirt';
export function omahaSurface(x: number, z: number): OmahaSurface {
  if (z < -11) return 'sand';
  if (z < 0.5) return 'shingle';
  if (z < 8.5) return 'road';
  if (Math.abs(x - OMAHA.drawX) < 3.6) return 'road';
  if (trenchDistance(x, z) < 2.3 || crater(x, z) < -0.12 || crater(x, z) > 0.12) return 'dirt';
  if (z < 58 && z > 34 && fbm(x / 17, z / 11, 3, SEED + 6) > 0.57) return 'marsh';
  if (fbm(x / 7, z / 7, 3, SEED + 7) > 0.64) return 'dirt';
  return 'grass';
}

export interface OmahaLayout {
  placements: Placement[];
  smoke: SmokeSource[];
  /** postazioni delle mitragliatrici: posizione e direzione di tiro */
  guns: { x: number; z: number; ry: number; name: string }[];
  /** la barca della squadra (si muove nella scena dello sbarco) e il tratto di muro che salta */
  boat: Placement;
  gate: Placement[];
}

export function omahaLayout(): OmahaLayout {
  const rng = new Rng(SEED);
  const placements: Placement[] = [];
  const put = (m: string, x: number, z: number, ry = 0, dy = 0) => placements.push({ m, x, y: omahaHeight(x, z) + dy, z, ry });

  // --- ostacoli, dal mare verso terra (il "fronte" dei moduli, -Y in Blender, qui guarda +Z: si gira verso il mare)
  const SEAWARD = Math.PI;
  for (let x = -94; x <= 94; x += 13) if (!rng.chance(0.12)) put('element_c', x + rng.range(-2.5, 2.5), -139 + rng.range(-2, 2), SEAWARD + rng.range(-0.15, 0.15), -0.1);
  for (let x = -97; x <= 97; x += 7.5) {
    const jx = x + rng.range(-1.6, 1.6), jz = -120 + rng.range(-3.5, 3.5);
    put(rng.chance(0.4) ? 'log_ramp' : 'stake', jx, jz, SEAWARD + rng.range(-0.12, 0.12), -0.08);
  }
  for (let row = 0; row < 3; row++) {
    for (let x = -97; x <= 97; x += 8.5) {
      if (rng.chance(0.16)) continue;
      put('hedgehog', x + (row % 2) * 4.2 + rng.range(-1.6, 1.6), -92 + row * 11 + rng.range(-2, 2), rng.range(0, 6.28), -0.12);
    }
  }
  // altri isolati: sono i ripari tra una fila e l'altra, dall'acqua fino al muro
  for (const [x, z] of [[4, -131], [20, -128], [-14, -130], [36, -121], [14, -109], [-6, -112], [28, -106], [-22, -108], [50, -110],
    [-44, -44], [-21, -38], [9, -47], [30, -36], [61, -42], [-60, -30], [-33, -24], [-7, -27], [15, -29], [38, -21], [54, -26], [74, -30], [2, -58], [22, -60], [-28, -56], [46, -56], [8, -15.5], [24, -16.5], [-15, -14.5], [-40, -15], [56, -14.5], [-2, -17]] as const) put('hedgehog', x, z, rng.range(0, 6.28), -0.12);

  // --- mezzi da sbarco e carri
  // i mezzi galleggiano: il pagliolo resta sopra il pelo dell'acqua, qualunque sia il fondale
  for (const [x, z, ry, y] of [[8, -157, 0.05, -0.08], [-17, -151, -0.22, -0.06], [37, -149, 0.4, -0.05], [-70, -154, 0.12, -0.08]] as const) placements.push({ m: 'lca', x, y, z, ry });
  const boat = placements.find((p) => p.m === 'lca')!;
  put('sherman', -34, -126, 0.12, -0.15);
  put('sherman', 26, -112, -0.22, -0.2);
  put('sherman_burnt', 66, -98, 0.5, -0.25);
  for (const [x, z] of [[-52, -96], [-8, -73], [17, -56], [44, -64], [-30, -28], [71, -52], [2, -22]] as const) put('beach_debris', x, z, rng.range(0, 6.28));
  // relitti sparsi dalla marea, più fitti dove si è sbarcato
  for (let i = 0; i < 26; i++) put('beach_debris', rng.range(-90, 90), rng.range(-128, -14), rng.range(0, 6.28), -0.03);

  // --- muro e filo spinato; il varco si apre durante la missione
  for (let x = -100; x < 100; x += 4) {
    if (Math.abs(x + 2 - OMAHA.drawX) < 5 || x === BREACH_X) continue;
    placements.push({ m: x < 16 ? 'masonry_wall' : 'timber_wall', x, y: 2.9, z: 0, ry: 0 });
    placements.push({ m: 'concertina', x, y: 4.35, z: 2.1, ry: 0 });
    if (x >= 16) placements.push({ m: 'concertina', x: x + 0.6, y: 4.35, z: 9.4, ry: 0 });
  }
  const gate: Placement[] = [
    { m: 'timber_wall', x: BREACH_X, y: 2.9, z: 0, ry: 0 },
    { m: 'concertina', x: BREACH_X, y: 4.35, z: 2.1, ry: 0 },
    { m: 'concertina', x: BREACH_X + 0.6, y: 4.35, z: 9.4, ry: 0 },
  ];
  // sbarramento alla bocca della gola
  for (const x of [-67, -64.4, -61.8, -59.2, -56.8]) put('roadblock', x, 11.5 + rng.range(-0.3, 0.3), rng.range(-0.2, 0.2));

  // --- caposaldo: casamatta che tira lungo la spiaggia, verso est
  put('casemate', -48.5, 14, Math.PI / 2, -0.15);
  put('casemate', -84, 4, Math.PI / 2, 0);
  const guns = [
    { x: -38, z: 115.2, ry: 0, name: 'spalla della gola' }, { x: -24, z: 115.8, ry: -0.1, name: 'bordo ovest' },
    { x: -8, z: 116.6, ry: 0.15, name: 'bordo centrale' }, { x: 36, z: 104, ry: 0.5, name: 'sotto il ciglio' },
    { x: 66, z: 118.4, ry: 0.25, name: 'bordo est' },
  ];
  for (const g of guns) put('mg_pit', g.x, g.z, g.ry + Math.PI, -0.35);

  // --- rivestimento delle trincee
  for (const line of TRENCHES) {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!;
      const len = Math.hypot(bx - ax, bz - az), n = Math.floor(len / 2.4);
      const ry = Math.atan2(-(bz - az), bx - ax);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        put('trench_boards', mix(ax, bx, t), mix(az, bz, t), ry, -0.28);
      }
    }
  }

  // --- ville del lungomare, distrutte
  for (const [x, z, ry, m] of [[-34, 21, 0.06, 'villa_a'], [-17, 24, -0.05, 'villa_b'], [3, 20, 0.1, 'villa_a'], [23, 26, Math.PI, 'villa_b'], [78, 22, 0.15, 'villa_a']] as const) {
    put(m, x, z, ry + Math.PI, -0.1);
    for (let i = 0; i < 4; i++) put('rubble_small', x + rng.range(-7, 7), z + rng.range(-7, 5), rng.range(0, 6));
  }
  // siepi basse e muretti dei giardini
  for (const [x, z, ry] of [[-26, 13, 0], [-9, 13.5, 0], [11, 13, 0], [30, 15, 0]] as const) put('low_wall', x, z, ry);

  // --- filo e cartelli: al piede della scarpata e sul ciglio
  for (let x = -40; x < 98; x += 4) if (!rng.chance(0.3)) put('barbed_wire', x, 59 + 5 * Math.sin(x * 0.06) + rng.range(-0.8, 0.8), rng.range(-0.08, 0.08));
  for (const [x, z] of [[28, 66], [41, 70], [63, 68], [38, 127], [53, 129], [60, 134], [70, 128], [14, 126]] as const) put('mine_sign', x, z, rng.range(-0.4, 0.4) + Math.PI);

  // --- vegetazione
  for (let i = 0; i < 2600; i++) {
    const x = rng.range(-99, 99), z = rng.range(10, 164);
    const s = omahaSurface(x, z);
    if (s !== 'marsh' && s !== 'grass') continue;
    if (s === 'grass' && rng.chance(0.35)) continue;
    put(s === 'marsh' ? 'reeds' : 'grass_tuft', x, z, rng.range(0, 6.28));
  }
  for (let i = 0; i < 110; i++) {
    const x = rng.range(-96, 96), z = rng.range(66, 112);
    if (Math.abs(x - OMAHA.drawX) < 14 || Math.abs(x - OMAHA.climbX) < 7) continue;
    put('gorse', x, z, rng.range(0, 6.28), -0.15);
  }
  for (let x = -20; x < 98; x += 4) if (Math.abs(x - 46) > 5) put('hedge', x, 158, 0, -0.2);

  const at = (x: number, z: number, kind: SmokeSource['kind'], dy = 0.5): SmokeSource => ({ x, y: omahaHeight(x, z) + dy, z, kind });
  // erba in fiamme: il fumo che copre la salita; più i relitti e una villa
  const smoke = [
    ...[[26, 72], [32, 66], [38, 80], [44, 70], [50, 88], [56, 74], [62, 82], [68, 68], [46, 98], [60, 96], [76, 80], [84, 72]].map(([x, z]) => at(x!, z!, 'grass')),
    at(66, -98, 'oil', 2), at(-17, -151, 'oil', 2), at(3, 20, 'oil', 4),
  ];
  return { placements, smoke, guns, boat, gate };
}
