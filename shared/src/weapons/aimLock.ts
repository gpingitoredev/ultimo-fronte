/**
 * Aggancio del bersaglio (modalità nascosta): sceglie l'avversario più vicino al mirino tra quelli
 * che si vedono e calcola dove puntare perché il colpo arrivi, tenendo conto di quanto corre
 * il bersaglio e di quanto cade il proiettile.
 *
 * Logica pura, senza grafica: il client la usa per girare la visuale, i test per controllarla.
 */
import type { Vec3 } from '../math.js';

export interface LockTarget {
  id: number;
  /** punti a cui mirare, dal preferito (testa) al ripiego (petto) */
  points: Vec3[];
  vel: Vec3;
}

export interface LockInput {
  eye: Vec3;
  /** direzione attuale dell'arma, rinculo compreso */
  yaw: number;
  pitch: number;
  bulletSpeed: number;
  gravity: number;
  /** quanto lontano dal mirino si va a cercare (rad) */
  maxAngle: number;
  /** distanza massima (m) */
  maxDist: number;
}

export interface Lock {
  id: number;
  /** direzione in cui puntare */
  yaw: number;
  pitch: number;
  point: Vec3;
  dist: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Direzione in cui sparare per colpire `point` che si muove con `vel`, partendo da `eye`. */
export function leadAngles(eye: Vec3, point: Vec3, vel: Vec3, bulletSpeed: number, gravity: number): { yaw: number; pitch: number; dist: number } {
  const dist = Math.hypot(point.x - eye.x, point.y - eye.y, point.z - eye.z);
  // due passaggi: il tempo di volo dipende dalla distanza del punto in cui sarà
  let fly = dist / bulletSpeed;
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < 2; i++) {
    x = point.x + vel.x * fly - eye.x;
    z = point.z + vel.z * fly - eye.z;
    y = point.y + vel.y * fly - eye.y;
    fly = Math.hypot(x, y, z) / bulletSpeed;
  }
  // il proiettile cade: si punta un po' più in alto
  y += 0.5 * gravity * fly * fly;
  return { yaw: Math.atan2(-x, -z), pitch: Math.atan2(y, Math.hypot(x, z)), dist };
}

/**
 * Il bersaglio da agganciare, o null.
 * @param visible si vede quel punto dagli occhi? (niente muri in mezzo)
 * @param keep id del bersaglio già agganciato: finché si vede resta quello (niente salti tra due nemici vicini)
 */
export function pickLock(s: LockInput, targets: readonly LockTarget[], visible: (p: Vec3) => boolean, keep: number | null = null): Lock | null {
  const cands: { t: LockTarget; off: number; dist: number }[] = [];
  for (const t of targets) {
    const p = t.points[0];
    if (!p) continue;
    const a = leadAngles(s.eye, p, t.vel, s.bulletSpeed, s.gravity);
    if (a.dist < 0.5 || a.dist > s.maxDist) continue;
    const off = Math.hypot(wrap(a.yaw - s.yaw) * Math.cos(a.pitch), a.pitch - s.pitch);
    if (off > s.maxAngle && t.id !== keep) continue;
    cands.push({ t, off, dist: a.dist });
  }
  // prima quello già agganciato, poi il più vicino al mirino (a parità, il più vicino di distanza)
  cands.sort((a, b) => (a.t.id === keep ? -1 : 0) - (b.t.id === keep ? -1 : 0) || a.off + a.dist * 0.0005 - (b.off + b.dist * 0.0005));
  for (const c of cands.slice(0, 8)) {
    // il primo punto che si vede: testa, altrimenti petto
    const point = c.t.points.find((p) => visible(p));
    if (!point) continue;
    const a = leadAngles(s.eye, point, c.t.vel, s.bulletSpeed, s.gravity);
    return { id: c.t.id, yaw: a.yaw, pitch: a.pitch, point, dist: a.dist };
  }
  return null;
}

/**
 * Quanto girare la visuale in questo fotogramma verso l'aggancio: veloce ma non istantaneo
 * (`rate` più alto = più rapido). Ritorna anche quanto manca, per raddrizzare i colpi.
 */
export function lockTurn(lock: Lock, yaw: number, pitch: number, rate: number, dt: number): { yaw: number; pitch: number; missYaw: number; missPitch: number } {
  const dy = wrap(lock.yaw - yaw), dp = lock.pitch - pitch;
  const k = 1 - Math.exp(-dt * rate);
  return { yaw: dy * k, pitch: dp * k, missYaw: dy, missPitch: dp };
}
