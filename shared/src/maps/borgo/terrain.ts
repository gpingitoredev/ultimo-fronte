/**
 * Terreno del borgo: una collina dolce con il paese in cima.
 * - dentro l'area di gioco le pendenze sono leggere (± 1 m circa);
 * - sotto ogni edificio il terreno viene spianato (la "piazzola");
 * - oltre il bordo il terreno scende verso la valle (solo paesaggio).
 */
import { hash2 } from './rng.js';

export interface Pad {
  /** rettangolo in coordinate mondo */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** quota del pavimento */
  height: number;
}

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

const SEED = 1944;

function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return (a * (1 - sx) + b * sx) * (1 - sz) + (c * (1 - sx) + d * sx) * sz;
}

export function fbm(x: number, z: number, octaves = 4, seed = SEED): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(x * f, z * f, seed + o * 17) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

/** Distanza (con segno, negativa dentro) da un rettangolo. */
export function rectDistance(r: Rect, x: number, z: number): number {
  const dx = Math.max(r.x0 - x, 0, x - r.x1);
  const dz = Math.max(r.z0 - z, 0, z - r.z1);
  const out = Math.hypot(dx, dz);
  if (out > 0) return out;
  return -Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z);
}

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

export class Terrain {
  constructor(
    /** metà lato dell'area di gioco (75 = mappa 150 x 150 m) */
    readonly half: number,
    private readonly pads: Pad[] = [],
    private readonly streets: Rect[] = [],
    /** forma del terreno diversa da quella del borgo (es. Normandia) */
    private readonly rawFn?: (x: number, z: number) => number,
    /** 0..1: quanto è sabbia (spiaggia) */
    private readonly sandFn?: (x: number, z: number) => number,
    /** quota del mare (se c'è) */
    readonly seaLevel?: number,
  ) {}

  sand(x: number, z: number): number {
    return this.sandFn ? this.sandFn(x, z) : 0;
  }

  /** Quota "naturale", senza piazzole. */
  raw(x: number, z: number): number {
    if (this.rawFn) return this.rawFn(x, z);
    // collina: leggera ondulazione + discesa dolce verso sud-est
    let h = (fbm(x / 45, z / 45) - 0.5) * 2.4 - (x + z) * 0.006;
    // oltre il bordo: il fianco della collina scende verso la valle
    const r = Math.max(Math.abs(x), Math.abs(z));
    const edge = this.half - 6;
    if (r > edge) {
      const d = r - edge;
      h -= d * d * 0.012 + d * 0.15;
      h += (fbm(x / 20, z / 20, 3, SEED + 5) - 0.5) * Math.min(d, 30) * 0.4;
    }
    return h;
  }

  /** Quota finale (con le piazzole spianate sotto gli edifici). */
  height(x: number, z: number): number {
    let h = this.raw(x, z);
    for (const p of this.pads) {
      const d = rectDistance(p, x, z);
      if (d > 3) continue;
      // dentro: poco sotto il pavimento (evita sfarfallii col solaio); fuori: si raccorda
      const inner = p.height - (d < -0.25 ? 0.12 : 0);
      const k = 1 - smooth(d / 3);
      h = h * (1 - k) + inner * k;
    }
    return h;
  }

  /** 1 sulle strade lastricate e in piazza, 0 sulla terra. */
  paved(x: number, z: number): number {
    let v = 0;
    for (const s of this.streets) {
      const d = rectDistance(s, x, z);
      v = Math.max(v, 1 - smooth((d + 0.6) / 1.2));
    }
    return v;
  }
}
