/**
 * Granate a mano: lancio, volo con rimbalzi, esplosione a tempo e danno.
 *
 * Logica pura: la usa la partita (server e battle royale nel browser) e anche la grafica,
 * che fa volare la granata con le stesse regole per mostrarla mentre il server decide.
 */
import type { Vec3 } from '../math.js';
import type { WorldHit } from './ballistics.js';

export const GRENADE = {
  /** secondi dal lancio all'esplosione */
  fuse: 3,
  /** velocità del lancio (m/s) e spinta verso l'alto */
  speed: 17,
  lift: 3,
  gravity: 9.81,
  /** quanto della velocità resta dopo un rimbalzo */
  bounce: 0.38,
  /** raggio oltre il quale non fa più danno (m) */
  radius: 7.5,
  /** danno a distanza zero: da vicino elimina anche chi è in piena salute */
  damage: 140,
  /** granate in tasca all'inizio e al massimo */
  start: 2,
  max: 4,
  /** secondi tra un lancio e il successivo */
  cooldown: 1,
} as const;

/** Nome dell'arma nelle eliminazioni («Marco ha eliminato Luca · Granata»). */
export const GRENADE_NAME = 'Granata';

export interface Grenade {
  id: number;
  owner: number;
  pos: Vec3;
  vel: Vec3;
  /** secondi che mancano all'esplosione */
  fuse: number;
  /** ferma a terra */
  rest: boolean;
}

type Raycast = (o: Vec3, d: Vec3, maxT: number) => WorldHit | null;

/** Velocità del lancio: davanti allo sguardo, un po' verso l'alto, più la corsa di chi lancia. */
export function throwVelocity(yaw: number, pitch: number, carry: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  const c = Math.cos(pitch);
  // yaw 0 = verso -Z
  const dir = { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c };
  return {
    x: dir.x * GRENADE.speed + carry.x * 0.6,
    y: dir.y * GRENADE.speed + GRENADE.lift + Math.max(0, carry.y) * 0.3,
    z: dir.z * GRENADE.speed + carry.z * 0.6,
  };
}

/** Un passo di volo: gravità, poi si avanza; se si tocca qualcosa si rimbalza. */
export function stepGrenade(g: Grenade, dt: number, raycast: Raycast): void {
  g.fuse -= dt;
  if (g.rest) return;
  g.vel.y -= GRENADE.gravity * dt;
  const sx = g.vel.x * dt, sy = g.vel.y * dt, sz = g.vel.z * dt;
  const len = Math.hypot(sx, sy, sz);
  if (len < 1e-6) return;
  const dir = { x: sx / len, y: sy / len, z: sz / len };
  const hit = raycast(g.pos, dir, len + 0.05);
  if (!hit) {
    g.pos.x += sx;
    g.pos.y += sy;
    g.pos.z += sz;
    return;
  }
  // si ferma appena prima della superficie e la velocità si "specchia" sulla normale
  const t = Math.max(0, hit.t - 0.05);
  g.pos.x += dir.x * t;
  g.pos.y += dir.y * t;
  g.pos.z += dir.z * t;
  const n = hit.normal;
  const vn = g.vel.x * n.x + g.vel.y * n.y + g.vel.z * n.z;
  g.vel.x = (g.vel.x - 2 * vn * n.x) * GRENADE.bounce;
  g.vel.y = (g.vel.y - 2 * vn * n.y) * GRENADE.bounce;
  g.vel.z = (g.vel.z - 2 * vn * n.z) * GRENADE.bounce;
  // su un pavimento e quasi ferma: resta lì
  if (n.y > 0.6 && Math.hypot(g.vel.x, g.vel.y, g.vel.z) < 1.2) {
    g.vel.x = g.vel.y = g.vel.z = 0;
    g.rest = true;
  }
}

/** Danno a una certa distanza dal punto dell'esplosione: pieno al centro, zero al bordo. */
export function blastDamage(dist: number): number {
  if (dist >= GRENADE.radius) return 0;
  const k = 1 - dist / GRENADE.radius;
  return GRENADE.damage * k * k;
}
