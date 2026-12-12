/**
 * Mira assistita, leggera: vicino a un nemico il mouse rallenta un po' e, mentre si mira o si spara,
 * la visuale scivola piano verso di lui. Non spara da sola e non aggancia: muovendo il mouse si è sempre liberi.
 * Non si usa nelle partite in rete, dove il vantaggio deve essere uguale per tutti.
 */
import type { Vec3 } from '../math.js';

export interface AssistTarget {
  /** punto a cui mirare */
  point: Vec3;
  /** mezza larghezza della figura (m) */
  radius: number;
}

export interface AssistResult {
  /** correzione della visuale in questo fotogramma (rad) */
  yaw: number;
  pitch: number;
  /** moltiplicatore della sensibilità del mouse (1 = normale) */
  slow: number;
}

const NONE: AssistResult = { yaw: 0, pitch: 0, slow: 1 };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * @param strength 0..1 (impostazione)
 * @param pull 0..1: quanto tirare (1 mirando, meno sparando dal fianco, 0 altrimenti)
 * @param visible controlla se il bersaglio si vede davvero (si chiede solo per il migliore)
 */
export function aimAssist(
  eye: Vec3, yaw: number, pitch: number, targets: readonly AssistTarget[], strength: number, pull: number, dt: number,
  visible: (t: AssistTarget) => boolean,
): AssistResult {
  if (strength <= 0) return NONE;
  let best: { t: AssistTarget; dy: number; dp: number; near: number } | null = null;
  for (const t of targets) {
    const x = t.point.x - eye.x, y = t.point.y - eye.y, z = t.point.z - eye.z;
    const flat = Math.hypot(x, z), d = Math.hypot(flat, y);
    if (d < 1.5 || d > 160) continue;
    const dy = wrap(Math.atan2(-x, -z) - yaw), dp = Math.atan2(y, flat) - pitch;
    const off = Math.hypot(dy * Math.cos(pitch), dp);
    // la zona è un po' più larga della figura: almeno 1,8°, mai più di 5°
    const cone = Math.max(0.031, Math.min(0.087, Math.atan(t.radius / d) * 2.4));
    const near = 1 - off / cone;
    if (near > 0 && (!best || near > best.near)) best = { t, dy, dp, near };
  }
  if (!best || !visible(best.t)) return NONE;
  const k = (1 - Math.exp(-dt * 5 * strength * pull)) * Math.min(1, best.near * 2);
  return { yaw: best.dy * k, pitch: best.dp * k, slow: 1 - 0.55 * strength * Math.min(1, best.near * 1.6) };
}
