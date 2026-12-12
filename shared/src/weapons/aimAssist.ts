/**
 * Mira assistita. Vicino a un nemico: il mouse rallenta, la visuale scivola verso di lui e lo segue mentre
 * corre, e i colpi quasi a segno vengono raddrizzati un poco. Non spara da sola, non gira la visuale verso
 * chi è fuori dalla zona del mirino e cede subito se si muove il mouse per andarsene.
 * Non si usa nelle partite in rete, dove il vantaggio deve essere uguale per tutti.
 */
import type { Vec3 } from '../math.js';

export interface AssistTarget {
  id: number;
  /** punti a cui mirare, dal migliore: si usa il primo che si vede */
  points: Vec3[];
  vel: Vec3;
}

export interface AssistInput {
  eye: Vec3;
  /** direzione dell'arma, rinculo compreso */
  yaw: number;
  pitch: number;
  /** di quanto il mouse ha girato la visuale dall'ultimo fotogramma */
  mouseYaw: number;
  mousePitch: number;
  ads: boolean;
  firing: boolean;
  bulletSpeed: number;
  gravity: number;
}

export interface AssistResult {
  /** correzione della visuale in questo fotogramma (rad) */
  yaw: number;
  pitch: number;
  /** moltiplicatore della sensibilità del mouse (1 = normale) */
  slow: number;
  /** correzione dei colpi (rad) */
  bendYaw: number;
  bendPitch: number;
}

const DEG = Math.PI / 180;
const NONE: AssistResult = { yaw: 0, pitch: 0, slow: 1, bendYaw: 0, bendPitch: 0 };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));

export class AimAssist {
  /** bersaglio seguito, e dove si trovava rispetto a noi nel fotogramma prima */
  private last: { id: number; yaw: number; pitch: number } | null = null;

  /**
   * @param strength 0..1 (impostazione)
   * @param visible si vede quel punto? (si chiede partendo dal nemico più vicino al mirino)
   */
  step(s: AssistInput, targets: readonly AssistTarget[], strength: number, dt: number, visible: (p: Vec3) => boolean): AssistResult {
    const was = this.last;
    this.last = null;
    if (strength <= 0 || dt <= 0) return NONE;
    const near: { id: number; point: Vec3; yaw: number; pitch: number; k: number }[] = [];
    for (const t of targets) for (const point of t.points) {
      const d0 = Math.hypot(point.x - s.eye.x, point.y - s.eye.y, point.z - s.eye.z);
      if (d0 < 1 || d0 > 170) continue;
      // dove sarà quando arriva il colpo, e quanto cade il colpo
      const fly = d0 / s.bulletSpeed;
      const x = point.x + t.vel.x * fly - s.eye.x, z = point.z + t.vel.z * fly - s.eye.z, y = point.y + 0.5 * s.gravity * fly * fly - s.eye.y;
      const flat = Math.hypot(x, z), yaw = Math.atan2(-x, -z), pitch = Math.atan2(y, flat);
      const off = Math.hypot(wrap(yaw - s.yaw) * Math.cos(pitch), pitch - s.pitch);
      // zona d'aiuto: da vicino la figura è grande e la zona anche
      const cone = Math.max((2 + 4 * strength) * DEG, Math.min((6 + 8 * strength) * DEG, Math.atan(0.5 / d0) * (2 + 2 * strength)));
      // chi si stava già seguendo ha un piccolo vantaggio: la mira non salta da uno all'altro
      const k = 1 - off / cone;
      if (k > 0) near.push({ id: t.id, point, yaw, pitch, k: k + (was?.id === t.id ? 0.15 : 0) - t.points.indexOf(point) * 0.05 });
    }
    near.sort((a, b) => b.k - a.k);
    const best = near.slice(0, 6).find((n) => visible(n.point));
    if (!best) return NONE;
    this.last = { id: best.id, yaw: best.yaw, pitch: best.pitch };

    const dy = wrap(best.yaw - s.yaw), dp = best.pitch - s.pitch;
    const how = s.ads ? 1 : s.firing ? 0.7 : 0.18;
    // se il mouse si allontana dal nemico, l'aiuto lascia andare
    const away = s.mouseYaw * dy + s.mousePitch * dp < 0 && Math.hypot(s.mouseYaw, s.mousePitch) > 0.35 * DEG;
    const grip = how * (away ? 0.15 : 1);
    const pull = 1 - Math.exp(-dt * 15 * strength * grip);
    let yaw = dy * pull, pitch = dp * pull;
    if (was?.id === best.id) {
      // insegue: lo stesso movimento del nemico visto da noi
      const follow = 0.9 * strength * grip;
      yaw += clamp(wrap(best.yaw - was.yaw), 0.05) * follow * (1 - pull);
      pitch += clamp(best.pitch - was.pitch, 0.05) * follow * (1 - pull);
    }
    const most = 1.6 * strength * DEG;
    const bend = s.ads ? 1 : 0.6;
    const miss = Math.hypot(dy, dp), fix = miss < most * 1.5 ? Math.min(1, most / Math.max(1e-6, miss)) * strength * bend : 0;
    return { yaw, pitch, slow: 1 - 0.6 * strength, bendYaw: dy * fix, bendPitch: dp * fix };
  }
}
