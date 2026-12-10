/**
 * Da descrizione di un edificio a elenco di moduli piazzati (Placement).
 *
 * Coordinate LOCALI dell'edificio (Three.js, Y in alto):
 *   x da 0 a w*3 lungo la facciata, z da 0 a d*3 in profondità,
 *   la facciata principale (con la porta) è sul lato z = d*3 e guarda verso +Z.
 * L'edificio viene poi ruotato di `rot` (multipli di 90°) e spostato in (ox, oz).
 *
 * Convenzione dei moduli (vedi tools/blender/borgo): un muro va lungo +X da 0 a 3,
 * con la faccia esterna verso +Z.
 */
import kit from './kit.json' with { type: 'json' };
import type { Placement } from '../mapDef.js';
import { Rng } from './rng.js';

const C = kit.cell;
const H = kit.floorHeight;
const T = kit.wallThickness;
const RISE = kit.roofRisePerCell;
const HALF_PI = Math.PI / 2;

export type BuildingKind = 'house' | 'church' | 'tower';

export interface BuildingDef {
  kind: BuildingKind;
  /** origine locale nel mondo */
  ox: number;
  oz: number;
  /** rotazione attorno a Y (0, ±π/2, π): la facciata guarda verso (sin rot, cos rot) */
  rot: number;
  /** celle lungo la facciata e in profondità (d pari: 2 o 4) */
  w: number;
  d: number;
  floors: number;
  /** 0 intatto, 1 leggero, 2 pesante, 3 rudere */
  damage: 0 | 1 | 2 | 3;
  seed: number;
  /** colore dell'intonaco */
  tint: number;
  /** quota del pavimento */
  base: number;
  /** stile dei materiali: undefined = borgo italiano, 'norman' = pietra e ardesia, guglia */
  style?: string;
}

export interface BuildingResult {
  placements: Placement[];
  /** punti da cui esce fumo (rovine) */
  smoke: { x: number; y: number; z: number }[];
}

/** Rettangolo occupato nel mondo. */
export function buildingRect(b: Pick<BuildingDef, 'ox' | 'oz' | 'rot' | 'w' | 'd'>) {
  const W = b.w * C;
  const D = b.d * C;
  const pts = [
    [0, 0],
    [W, 0],
    [0, D],
    [W, D],
  ].map(([x, z]) => toWorld(b, x!, z!));
  return {
    x0: Math.min(...pts.map((p) => p.x)),
    x1: Math.max(...pts.map((p) => p.x)),
    z0: Math.min(...pts.map((p) => p.z)),
    z1: Math.max(...pts.map((p) => p.z)),
  };
}

export function toWorld(b: Pick<BuildingDef, 'ox' | 'oz' | 'rot'>, x: number, z: number) {
  const c = Math.round(Math.cos(b.rot));
  const s = Math.round(Math.sin(b.rot));
  return { x: b.ox + x * c + z * s, z: b.oz - x * s + z * c };
}

export function generateBuilding(b: BuildingDef): BuildingResult {
  const rng = new Rng(b.seed);
  const out: Placement[] = [];
  const smoke: BuildingResult['smoke'] = [];
  const W = b.w * C;
  const D = b.d * C;
  const ruin = b.damage === 3;
  const isTower = b.kind === 'tower';
  const isChurch = b.kind === 'church';

  const add = (m: string, x: number, y: number, z: number, ry = 0, tint?: number) => {
    const p = toWorld(b, x, z);
    const pl: Placement = { m, x: p.x, y: b.base + y, z: p.z, ry: ry + b.rot };
    if (tint !== undefined) pl.tint = tint;
    if (b.style) pl.style = b.style;
    out.push(pl);
  };

  // --- scale: una rampa di 3 m (12 gradini) per piano, lungo una "fascia" larga 1.5 m.
  //   fascia 'back': lungo il muro posteriore (z 0..1.5), sale verso +X
  //   fascia 'mid':  accanto (z 1.5..3), sale verso -X (solo campanile: rampe a zig-zag)
  // Sul piano di sopra, sopra la rampa, il solaio ha un'apertura con la ringhiera.
  interface Stair { x0: number; strip: 'back' | 'mid' }
  const stairs: (Stair | null)[] = [];
  const levels = isTower ? b.floors + 1 : b.floors; // il campanile ha la cella campanaria in più
  for (let f = 0; f < levels - 1; f++) {
    if (ruin || isChurch) stairs.push(null);
    else if (isTower) stairs.push({ x0: 1.5, strip: f % 2 === 0 ? 'back' : 'mid' });
    else if (f === 0) stairs.push({ x0: 1.5, strip: 'back' });
    else if (f === 1 && b.w >= 3) stairs.push({ x0: 4.5, strip: 'back' }); // seconda rampa in continuazione
    else stairs.push(null);
  }
  const effectiveFloors = isTower ? levels : ruin ? Math.min(b.floors, 2) : b.floors;

  // --- muri
  type Side = 'front' | 'back' | 'left' | 'right';
  const doorIdx = isChurch ? Math.floor(b.w / 2) : rng.int(0, b.w - 1);

  const pickWall = (side: Side, i: number, f: number): string => {
    const belfry = isTower && f === levels - 1;
    if (belfry) return 'wall_arch';
    if (side === 'front' && f === 0 && i === doorIdx) {
      if (ruin) return rng.chance(0.5) ? 'wall_door' : 'wall_broken_b';
      return b.damage >= 1 && rng.chance(0.5) ? 'wall_door_b' : 'wall_door';
    }
    // le scale corrono lungo il muro posteriore: lì niente finestre
    const st = stairs[f];
    if (side === 'back' && st && st.strip === 'back' && i * C < st.x0 + C && (i + 1) * C > st.x0) return 'wall';
    if (ruin) {
      if (f >= 1) return rng.pick(['wall_broken_c', 'wall_broken_c', 'wall_broken_b', 'none']);
      return rng.pick(['wall_broken_b', 'wall_broken_c', 'wall_broken_a', 'wall', 'wall_window_b']);
    }
    if (isChurch) {
      if (f === 0) return side === 'front' || side === 'back' ? 'wall' : rng.chance(0.15 * b.damage) ? 'wall_broken_a' : 'wall';
      return side === 'front' || side === 'back' ? 'wall_window' : 'wall';
    }
    if (isTower) return f % 2 === 1 && (side === 'front' || side === 'right') ? 'wall_window' : 'wall';
    const r = rng.next();
    const pBroken = [0, 0.06, 0.18][b.damage]!;
    if (r < pBroken) return f === 0 ? 'wall_broken_a' : rng.pick(['wall_broken_a', 'wall_broken_b']);
    const windowChance = f === 0 ? (side === 'front' ? 0.65 : 0.4) : side === 'front' ? 0.85 : 0.55;
    if (rng.chance(windowChance)) return b.damage >= 1 && rng.chance(0.35) ? 'wall_window_b' : 'wall_window';
    return 'wall';
  };

  const segment = (side: Side, i: number, y: number, m: string) => {
    if (m === 'none') return;
    const tint = b.tint;
    if (side === 'front') add(m, i * C, y, D, 0, tint);
    else if (side === 'back') add(m, (i + 1) * C, y, 0, Math.PI, tint);
    else if (side === 'left') add(m, 0, y, i * C, -HALF_PI, tint);
    else add(m, W, y, (i + 1) * C, HALF_PI, tint);
  };

  for (let f = 0; f < effectiveFloors; f++) {
    const y = f * H;
    for (const side of ['front', 'back', 'left', 'right'] as const) {
      const n = side === 'front' || side === 'back' ? b.w : b.d;
      for (let i = 0; i < n; i++) {
        const m = pickWall(side, i, f);
        segment(side, i, y, m);
        if (f === 0 && !m.startsWith('wall_door') && m !== 'none' && !ruin) segment(side, i, 0, 'plinth');
      }
    }
    if (!ruin || f === 0) for (const [x, z] of [[0, 0], [W, 0], [0, D], [W, D]] as const) add('corner', x, y, z);
  }

  // --- solai
  for (let i = 0; i < b.w; i++) for (let j = 0; j < b.d; j++) add('floor', i * C, 0, (j + 1) * C);
  // solai intermedi: dal primo piano all'ultimo (l'ultimo piano ha il tetto sopra)
  const slabLevels = isChurch ? 0 : effectiveFloors;
  const Q = C / 2;
  for (let f = 1; f < slabLevels; f++) {
    const hole = stairs[f - 1];
    const hz0 = hole?.strip === 'mid' ? Q : 0;
    for (let i = 0; i < b.w; i++) {
      for (let j = 0; j < b.d; j++) {
        const cellHit = hole && j === 0 && i * C < hole.x0 + C && (i + 1) * C > hole.x0;
        if (cellHit) {
          // cella attraversata dall'apertura: solo i quarti di solaio fuori dall'apertura
          for (const qx of [0, Q]) {
            for (const qz of [0, Q]) {
              const x = i * C + qx;
              const inHole = x >= hole.x0 - 1e-6 && x < hole.x0 + C - 1e-6 && Math.abs(qz - hz0) < 1e-6;
              if (!inHole) add('floor_quarter', x, f * H, qz + Q);
            }
          }
          continue;
        }
        let m = 'floor';
        if (ruin) m = rng.chance(0.5) ? 'floor_broken' : 'none';
        else if (b.damage >= 2 && j >= 1 && rng.chance(0.3)) m = 'floor_broken';
        if (m !== 'none') add(m, i * C, f * H, (j + 1) * C);
      }
    }
    if (hole) {
      add('railing', hole.x0, f * H, Q);
      if (hole.strip === 'mid') add('railing', hole.x0, f * H, C);
    }
  }
  stairs.forEach((s, f) => {
    if (!s) return;
    if (s.strip === 'back') add('stairs', s.x0, f * H, Q, 0);
    else add('stairs', s.x0 + C, f * H, Q, Math.PI);
  });

  // --- tetto
  const top = effectiveFloors * H;
  if (isTower) {
    for (const side of ['front', 'back'] as const) for (let i = 0; i < b.w; i++) segment(side, i, top, 'cornice');
    add(b.style === 'norman' ? 'spire' : 'roof_pyramid', 0, top, D);
    add('bell', W / 2, top - H + 2.0, D / 2);
  } else if (!ruin) {
    const rows = b.d / 2;
    const pBroken = [0, 0.12, 0.35][b.damage]!;
    const pBeams = [0, 0.04, 0.2][b.damage]!;
    for (let i = 0; i < b.w; i++) {
      let beamsHere = 0;
      for (let k = 0; k < rows; k++) {
        for (const front of [true, false]) {
          let m = k === 0 ? 'roof_eave' : 'roof_slope';
          const r = rng.next();
          if (r < pBeams) {
            m = 'roof_beams';
            beamsHere++;
          } else if (r < pBeams + pBroken) m = 'roof_slope_broken';
          if (front) add(m, i * C, top + k * RISE, D + T / 2 - k * C, 0);
          else add(m, (i + 1) * C, top + k * RISE, -T / 2 + k * C, Math.PI);
        }
      }
      if (beamsHere < 2) add('roof_ridge', i * C, top + rows * RISE + 0.02, D / 2);
      for (const front of [true, false]) {
        const m = 'cornice';
        if (front) add(m, i * C, top, D, 0, b.tint);
        else add(m, (i + 1) * C, top, 0, Math.PI, b.tint);
      }
    }
    for (let k = 0; k < rows; k++) {
      const m = k === 0 ? 'gable_low' : 'gable_high';
      for (const x of [0, W]) {
        add(m, x, top, D - k * C, HALF_PI, b.tint);
        add(m, x, top, k * C, -HALF_PI, b.tint);
      }
    }
    if (!isChurch && rng.chance(0.6)) {
      const z = D / 2 + 1.2;
      const ySlope = top + ((D + T / 2 - z) / C) * RISE;
      add('chimney', rng.range(1, W - 1), ySlope + 0.3, z);
    }
    if (b.damage >= 2) smoke.push({ ...toWorld(b, W / 2, D / 2), y: b.base + top + 1 });
  } else {
    // rudere: macerie dentro, travi cadute, fumo
    add('rubble_pile', W / 2, 0, D / 2, rng.range(0, Math.PI));
    add('beam', W * 0.3, 0.2, D * 0.6, rng.range(0, Math.PI));
    smoke.push({ ...toWorld(b, W / 2, D / 2), y: b.base + 1 });
  }

  // --- arredo interno essenziale
  if (!isTower && !ruin) {
    for (let i = 0; i < b.w; i++) {
      for (let j = 0; j < b.d; j++) {
        if (j === 0) continue; // fila delle scale
        if (j === b.d - 1 && i === doorIdx) continue; // davanti alla porta
        const r = rng.next();
        const x = i * C + 1.5 + rng.range(-0.6, 0.6);
        const z = j * C + 1.5 + rng.range(-0.6, 0.6);
        if (b.damage >= 2 && r < 0.25) add('rubble_small', x, 0, z, rng.range(0, 3));
        else if (r < 0.15) add('crate', x, 0, z, rng.range(0, 3));
        else if (r < 0.22) add('barrel', x, 0, z);
      }
    }
  }

  return { placements: out, smoke };
}
