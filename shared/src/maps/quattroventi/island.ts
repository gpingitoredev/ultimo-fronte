/**
 * QUATTROVENTI: l'isola nel cielo. Forma, quote, climi e colori del terreno.
 *
 *   nord  (-z)  Tramontana: ghiacciaio, altopiano e lago gelato
 *   sud   (+z)  Scirocco:   canyon, tre mesa e un ponte
 *   ovest (-x)  Ponente:    giungla, stagno e tempio a gradoni
 *   est   (+x)  Levante:    vulcano a terrazze, cratere e fiume di lava
 *   centro      la Rosa: piazza rotonda con la Torre dei Venti
 *
 * Il terreno è una lista di "forme" applicate in ordine (altopiani, rampe, conche): per cambiare
 * l'isola si cambia un numero qui, e la stessa quota vale per fisica, bot, grafica e Blender.
 */
import { fbm } from '../borgo/terrain.js';

export type Wind = 'tramontana' | 'scirocco' | 'ponente' | 'levante';
export const WINDS: readonly Wind[] = ['tramontana', 'levante', 'scirocco', 'ponente'];
/** centro di ogni territorio (per la burrasca, le insegne e i segnaposto) */
export const WIND_CENTER: Record<Wind, { x: number; z: number }> = {
  tramontana: { x: 0, z: -32 }, scirocco: { x: 0, z: 32 }, ponente: { x: -32, z: 0 }, levante: { x: 32, z: 0 },
};
export const PLAZA_R = 13;
export const VOID = -90;
const SEED = 4704;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Raggio dell'isola in quella direzione. */
export function edgeRadius(a: number): number {
  return 50 + 2.6 * Math.sin(3 * a + 0.8) + 1.8 * Math.sin(5 * a + 2.1) + 0.9 * Math.sin(11 * a);
}
export const inside = (x: number, z: number, margin = 0): boolean => Math.hypot(x, z) < edgeRadius(Math.atan2(z, x)) - margin;

/** Territorio di un punto (null = piazza centrale). */
export function windAt(x: number, z: number): Wind | null {
  if (Math.hypot(x, z) < PLAZA_R) return null;
  return Math.abs(x) > Math.abs(z) ? (x > 0 ? 'levante' : 'ponente') : z > 0 ? 'scirocco' : 'tramontana';
}
/** Quanto pesa ogni clima in un punto (sfumano in una dozzina di metri lungo le diagonali). */
export function climates(x: number, z: number): Record<Wind, number> {
  const w = 7 + 0.06 * Math.hypot(x, z), wob = (fbm(x / 9, z / 9, 2, SEED + 9) - 0.5) * 9;
  const we = smooth(-w, w, Math.abs(x) - Math.abs(z) + wob);
  const e = smooth(-6, 6, x), s = smooth(-6, 6, z);
  return { levante: we * e, ponente: we * (1 - e), scirocco: (1 - we) * s, tramontana: (1 - we) * (1 - s) };
}

// ------------------------------------------------------------------ forme

type Shape =
  /** rialzo (o conca) piatto con il bordo ripido */
  | { t: 'mesa'; x: number; z: number; rx: number; rz: number; h: number; edge?: number }
  /** rampa dritta da un punto all'altro */
  | { t: 'rampa'; a: [number, number, number]; b: [number, number, number]; w: number }
  /** solco lungo una linea */
  | { t: 'solco'; a: [number, number]; b: [number, number]; w: number; h: number };

const SHAPES: readonly Shape[] = [
  // Tramontana
  { t: 'mesa', x: 0, z: -21.5, rx: 8, rz: 5, h: 0.75, edge: 2 },
  { t: 'mesa', x: -1, z: -39, rx: 23, rz: 8.6, h: 7, edge: 1.4 },
  { t: 'rampa', a: [-22, -19, 1.3], b: [-17, -33.5, 7], w: 3 },
  { t: 'rampa', a: [20, -20, 1.3], b: [15, -33.5, 7], w: 3 },
  // Scirocco
  { t: 'solco', a: [-0.5, 17], b: [0.5, 40], w: 3.6, h: -1.4 },
  { t: 'mesa', x: -14, z: 30, rx: 8.5, rz: 6.2, h: 6, edge: 1.3 },
  { t: 'mesa', x: 13.5, z: 31.5, rx: 9, rz: 6.6, h: 6, edge: 1.3 },
  { t: 'rampa', a: [-29.5, 24, 0.9], b: [-20.5, 30, 6], w: 2.5 },
  { t: 'rampa', a: [26.5, 17.5, 0.9], b: [18.5, 28, 6], w: 2.5 },
  { t: 'mesa', x: 0, z: 45.5, rx: 11, rz: 3.6, h: 2.6, edge: 2.2 },
  { t: 'rampa', a: [8.5, 45, 2.6], b: [13.5, 36.5, 6], w: 2.2 },
  // Ponente
  { t: 'mesa', x: -33, z: 0, rx: 12.5, rz: 12.5, h: 0.9, edge: 3 },
  { t: 'mesa', x: -19.5, z: -9.5, rx: 5, rz: 4, h: -0.45, edge: 2.5 },
  { t: 'mesa', x: -35, z: 20.5, rx: 6.5, rz: 5, h: 4, edge: 1.3 },
  { t: 'rampa', a: [-22, 19, 1], b: [-31, 20.5, 4], w: 2.4 },
  // Levante: terrazza, cono, cratere
  { t: 'mesa', x: 36, z: 0, rx: 14, rz: 14, h: 5, edge: 1.4 },
  { t: 'mesa', x: 37, z: 0, rx: 9, rz: 9, h: 9, edge: 1.2 },
  { t: 'mesa', x: 37, z: 0, rx: 5.2, rz: 5.2, h: 6.6, edge: 1 },
  { t: 'rampa', a: [17.5, -13, 1.1], b: [28, -9, 5], w: 2.6 },
  { t: 'rampa', a: [18.5, 12, 1.1], b: [27.5, 8, 5], w: 2.6 },
  { t: 'rampa', a: [30, -11.5, 5], b: [37.5, -7.4, 9], w: 1.9 },
  { t: 'rampa', a: [30, 11.5, 5], b: [37.5, 7.4, 9], w: 1.9 },
  { t: 'solco', a: [30.7, 21.8], b: [35, 33], w: 2.2, h: -0.3 },
];

/** Punti lungo le rampe: qui non si appoggia niente, altrimenti non si sale più. */
export function rampPoints(): [number, number, number][] {
  return SHAPES.flatMap((s) => {
    if (s.t !== 'rampa') return [];
    // si parte un po' prima e si arriva un po' dopo: servono liberi anche i due imbocchi
    return Array.from({ length: 11 }, (_, i): [number, number, number] => {
      const t = -0.2 + (i / 10) * 1.4;
      return [s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t, s.w];
    });
  });
}

/** Quota del terreno. Fuori dall'isola c'è il vuoto. */
export function islandHeight(x: number, z: number): number {
  const r = Math.hypot(x, z), R = edgeRadius(Math.atan2(z, x));
  if (r > R + 0.2) return VOID;
  // campagna: ondulata, più mossa lontano dalla piazza
  const c = climates(x, z), n = fbm(x / 11, z / 11, 3, SEED) - 0.5;
  let h = 1 + n * (1.1 * c.tramontana + 1.5 * c.scirocco + 1.7 * c.ponente + 1 * c.levante);
  for (const s of SHAPES) {
    if (s.t === 'mesa') {
      const dx = (x - s.x) / s.rx, dz = (z - s.z) / s.rz, d = Math.hypot(dx, dz), e = (s.edge ?? 1.4) / Math.min(s.rx, s.rz);
      if (d < 1 + e) h = mix(s.h, h, smooth(1, 1 + e, d));
    } else {
      const ax = s.a[0], az = s.a[1], bx = s.b[0], bz = s.b[1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
      const t = clamp01(((x - ax) * dx + (z - az) * dz) / L2), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (s.t === 'rampa') {
        if (d < s.w + 1) h = mix(mix(s.a[2]!, s.b[2]!, t), h, smooth(s.w, s.w + 1, d));
      } else if (d < s.w + 1.8) h = mix(s.h, h, smooth(s.w * 0.55, s.w + 1.8, d));
    }
  }
  // la piazza è piana, con un raccordo dolce
  h = mix(0, h, smooth(PLAZA_R, PLAZA_R + 5, r));
  // il ciglio si abbassa appena: si vede dove finisce l'isola
  return h - 0.5 * smooth(R - 2, R, r);
}
