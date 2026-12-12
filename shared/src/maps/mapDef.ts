/**
 * Descrizione dati di una mappa: la stessa lista di forme serve
 * al client (per disegnarla) e alla fisica (per le collisioni).
 */
import type { Vec3 } from '../math.js';

export interface BoxDef {
  /** Centro della scatola. */
  pos: Vec3;
  /** Dimensioni complete (larghezza, altezza, profondità). */
  size: Vec3;
  /** Rotazione in radianti, ordine XYZ (come Three.js). */
  rot?: Vec3;
  /** Colore in esadecimale, solo per la grafica. */
  color: number;
  /** Solo collisione, non si disegna (es. i confini della mappa). */
  invisible?: boolean;
}

/** Un modulo del kit (muro, tetto, oggetto…) piazzato nel mondo. */
export interface Placement {
  /** nome del modulo (come in modules.glb) */
  m: string;
  x: number;
  y: number;
  z: number;
  /** rotazione attorno a Y (radianti) */
  ry: number;
  /** colore dell'intonaco (solo grafica) */
  tint?: number;
  /** stile dei materiali (solo grafica): 'norman' = pietra e ardesia */
  style?: string;
}

/** Scatola di collisione di un modulo, nelle sue coordinate locali. */
export interface ColliderBox {
  c: number[];
  s: number[];
  /** quaternione x, y, z, w */
  q: number[];
}

export interface ModuleInfo {
  category: string;
  colliders: ColliderBox[];
}

/** Terreno: funzioni di quota e di "lastricato". */
export interface TerrainDef {
  /** metà lato dell'area di gioco */
  half: number;
  /** area di gioco vera, se non è un quadrato centrato: fisica e grafica si limitano a questa */
  bounds?: { x0: number; x1: number; z0: number; z1: number };
  height(x: number, z: number): number;
  paved(x: number, z: number): number;
  /** 0..1 sabbia (facoltativo) */
  sand?(x: number, z: number): number;
  /** quota del mare (facoltativa) */
  seaLevel?: number;
}

export interface SpawnPoint {
  pos: Vec3;
  yaw: number;
}

export interface MapDef {
  /** Pezzi che si muovono durante una missione: la barca dello sbarco, lo sbarramento che salta in aria. */
  actors?: { boat: Placement; gate: Placement[] };
  /** Rifornimenti fisici, in ordine stabile anche sulla rete locale. */
  supplies?: { pos: Vec3; item: string; yaw: number }[];
  name: string;
  spawn: Vec3;
  /** Rotazione iniziale della visuale (radianti). */
  spawnYaw: number;
  boxes: BoxDef[];
  spawns?: SpawnPoint[];
  placements?: Placement[];
  modules?: Record<string, ModuleInfo>;
  terrain?: TerrainDef;
  /** sorgenti di fumo (rovine, tetti in fiamme) */
  smoke?: SmokeSource[];
}

/** 'oil' (se manca) = colonna scura; 'grass' = fumo chiaro e basso che si allarga col vento. */
export interface SmokeSource extends Vec3 {
  kind?: 'oil' | 'grass';
}

/** Quaternione da angoli di Eulero in ordine XYZ (stessa formula di Three.js). */
export function quatFromEulerXYZ(r: Vec3): { x: number; y: number; z: number; w: number } {
  const c1 = Math.cos(r.x / 2), c2 = Math.cos(r.y / 2), c3 = Math.cos(r.z / 2);
  const s1 = Math.sin(r.x / 2), s2 = Math.sin(r.y / 2), s3 = Math.sin(r.z / 2);
  return {
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 + s1 * s2 * c3,
    w: c1 * c2 * c3 - s1 * s2 * s3,
  };
}
