/**
 * Zone colpibili di un soldato (testa, busto, bacino, gambe) e intersezione con un raggio.
 * Coordinate: `pos` = piedi, `yaw` = rotazione del soldato.
 */
import type { Vec3 } from '../math.js';

export type HitZone = 'head' | 'torso' | 'pelvis' | 'legs';

interface BoxPart {
  zone: HitZone;
  /** centro rispetto ai piedi */
  c: Vec3;
  /** semi-dimensioni */
  h: Vec3;
}

const STAND: { head: { c: Vec3; r: number }; boxes: BoxPart[] } = {
  head: { c: { x: 0, y: 1.67, z: 0 }, r: 0.14 },
  boxes: [
    { zone: 'torso', c: { x: 0, y: 1.28, z: 0 }, h: { x: 0.22, y: 0.24, z: 0.15 } },
    { zone: 'pelvis', c: { x: 0, y: 0.95, z: 0 }, h: { x: 0.19, y: 0.1, z: 0.13 } },
    { zone: 'legs', c: { x: 0, y: 0.43, z: 0 }, h: { x: 0.19, y: 0.43, z: 0.13 } },
  ],
};

export interface TargetPose {
  pos: Vec3;
  yaw: number;
  /** 0 in piedi … 1 accovacciato */
  crouch: number;
}

export interface ZoneHit {
  zone: HitZone;
  t: number;
}

function raySphere(o: Vec3, d: Vec3, c: Vec3, r: number): number | null {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : null;
}

/** Raggio contro scatola orientata (rotazione solo attorno a Y). */
function rayBox(o: Vec3, d: Vec3, c: Vec3, h: Vec3, yaw: number): number | null {
  const cs = Math.cos(-yaw), sn = Math.sin(-yaw);
  // porta il raggio nello spazio locale della scatola
  const px = o.x - c.x, pz = o.z - c.z;
  const lo = { x: px * cs + pz * sn, y: o.y - c.y, z: -px * sn + pz * cs };
  const ld = { x: d.x * cs + d.z * sn, y: d.y, z: -d.x * sn + d.z * cs };
  let tmin = -Infinity, tmax = Infinity;
  for (const ax of ['x', 'y', 'z'] as const) {
    const inv = 1 / (ld[ax] || 1e-12);
    let t1 = (-h[ax] - lo[ax]) * inv;
    let t2 = (h[ax] - lo[ax]) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  return tmin >= 0 ? tmin : 0;
}

/**
 * Primo punto colpito lungo il raggio (o + d*t, d normalizzato) entro maxT.
 * Ritorna null se il raggio manca il soldato.
 */
export function raycastSoldier(o: Vec3, d: Vec3, maxT: number, pose: TargetPose): ZoneHit | null {
  const drop = pose.crouch * 0.6; // accovacciato: tutto più in basso
  const at = (v: Vec3, scaleY = 1): Vec3 => ({ x: pose.pos.x + v.x, y: pose.pos.y + v.y * scaleY - (v.y > 0.8 ? drop : drop * 0.4), z: pose.pos.z + v.z });
  let best: ZoneHit | null = null;
  const th = raySphere(o, d, at(STAND.head.c), STAND.head.r);
  if (th !== null && th <= maxT) best = { zone: 'head', t: th };
  for (const b of STAND.boxes) {
    const h = b.zone === 'legs' ? { ...b.h, y: b.h.y * (1 - pose.crouch * 0.4) } : b.h;
    const t = rayBox(o, d, at(b.c, b.zone === 'legs' ? 1 - pose.crouch * 0.4 : 1), h, pose.yaw);
    if (t !== null && t <= maxT && (!best || t < best.t)) best = { zone: b.zone, t };
  }
  return best;
}

/** Moltiplicatore di danno della zona. */
export function zoneMultiplier(zone: HitZone, headMul: number, limbMul: number): number {
  if (zone === 'head') return headMul;
  if (zone === 'legs') return limbMul;
  return 1;
}
