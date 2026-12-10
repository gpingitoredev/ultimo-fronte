/**
 * Proiettili veri (non istantanei): hanno velocità e cadono per gravità.
 * A ogni passo si controlla il tratto percorso contro il mondo e contro i soldati.
 */
import type { WeaponDef } from '../config/weapons.js';
import type { Vec3 } from '../math.js';
import { damageAt } from './weaponState.js';
import { raycastSoldier, zoneMultiplier, type HitZone, type TargetPose } from './hitbox.js';

export interface Bullet {
  id: number;
  owner: number;
  def: WeaponDef;
  pos: Vec3;
  vel: Vec3;
  /** distanza percorsa */
  travelled: number;
  /** tempo di vita rimanente */
  life: number;
  tracer: boolean;
  alive: boolean;
}

export interface WorldHit {
  point: Vec3;
  normal: Vec3;
  /** tipo di superficie (per suono e particelle) */
  surface: string;
  t: number;
}

export interface BulletTarget {
  id: number;
  pose: TargetPose;
}

export type BulletResult =
  | { kind: 'world'; bullet: Bullet; hit: WorldHit }
  | { kind: 'target'; bullet: Bullet; targetId: number; zone: HitZone; damage: number; point: Vec3; distance: number }
  | { kind: 'expired'; bullet: Bullet };

let nextId = 1;

export function fireBullet(def: WeaponDef, owner: number, origin: Vec3, dir: Vec3, tracer: boolean): Bullet {
  return {
    id: nextId++,
    owner,
    def,
    pos: { ...origin },
    vel: { x: dir.x * def.bulletSpeed, y: dir.y * def.bulletSpeed, z: dir.z * def.bulletSpeed },
    travelled: 0,
    life: Math.min(3, (def.range.zero * 1.6) / def.bulletSpeed + 0.4),
    tracer,
    alive: true,
  };
}

/**
 * Avanza un proiettile di `dt`.
 * `raycastWorld(o, d, maxT)` → primo impatto col mondo (o null).
 */
export function stepBullet(
  b: Bullet,
  dt: number,
  raycastWorld: (o: Vec3, d: Vec3, maxT: number) => WorldHit | null,
  targets: BulletTarget[],
): BulletResult | null {
  if (!b.alive) return null;
  const from = { ...b.pos };
  b.vel.y -= b.def.gravity * dt;
  const step = { x: b.vel.x * dt, y: b.vel.y * dt, z: b.vel.z * dt };
  const len = Math.hypot(step.x, step.y, step.z);
  const d = { x: step.x / len, y: step.y / len, z: step.z / len };

  const wh = raycastWorld(from, d, len);
  let bestT = wh ? wh.t : len;
  let tHit: { id: number; zone: HitZone; t: number } | null = null;
  for (const tg of targets) {
    if (tg.id === b.owner) continue;
    const h = raycastSoldier(from, d, bestT, tg.pose);
    if (h && h.t <= bestT) {
      bestT = h.t;
      tHit = { id: tg.id, zone: h.zone, t: h.t };
    }
  }

  if (tHit) {
    b.alive = false;
    const point = { x: from.x + d.x * tHit.t, y: from.y + d.y * tHit.t, z: from.z + d.z * tHit.t };
    b.pos = point;
    const distance = b.travelled + tHit.t;
    const dmg = damageAt(b.def, distance) * zoneMultiplier(tHit.zone, b.def.headMul, b.def.limbMul);
    return { kind: 'target', bullet: b, targetId: tHit.id, zone: tHit.zone, damage: dmg, point, distance };
  }
  if (wh) {
    b.alive = false;
    b.pos = wh.point;
    b.travelled += wh.t;
    return { kind: 'world', bullet: b, hit: wh };
  }
  b.pos = { x: from.x + step.x, y: from.y + step.y, z: from.z + step.z };
  b.travelled += len;
  b.life -= dt;
  if (b.life <= 0) {
    b.alive = false;
    return { kind: 'expired', bullet: b };
  }
  return null;
}
