/**
 * Mira assistita. Vicino a un nemico: il mouse rallenta, la visuale scivola verso di lui e lo segue mentre
 * corre, e i colpi quasi a segno vengono raddrizzati un poco. Non spara da sola, non gira la visuale verso
 * chi è fuori dalla zona del mirino e cede subito se si muove il mouse per andarsene.
 *
 * Perché sia fluida (e non "a scatti"):
 *  - il punto da seguire passa da un filtro che conosce la velocità del nemico: niente salti quando
 *    arriva un aggiornamento dalla rete, e nessun ritardo mentre corre;
 *  - l'inseguimento usa la velocità del nemico rispetto a noi, non la differenza tra due fotogrammi
 *    (che con schermi veloci vale zero in un fotogramma e il doppio nel successivo);
 *  - il rallentamento del mouse cresce e cala con dolcezza, ed è pieno solo con il mirino sul nemico:
 *    al bordo della zona quasi non si sente, e se si tira via il mouse si allenta subito;
 *  - se il nemico sparisce un attimo (un palo, un ramo) lo si tiene per un istante invece di mollarlo.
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
  /** nostra velocità (per capire come si sposta il nemico visto da noi) */
  vel?: Vec3;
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
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
/** per quanto si tiene un nemico appena sparito dietro qualcosa (s) */
const GRACE = 0.15;

interface Track {
  id: number;
  /** quale dei punti del nemico (petto, testa…) */
  point: number;
  /** direzione filtrata verso il nemico */
  yaw: number;
  pitch: number;
  /** quanto si sposta, visto da noi (rad/s) */
  rateYaw: number;
  ratePitch: number;
  /** da quanto non si vede (s) */
  lost: number;
}

interface Candidate {
  id: number;
  index: number;
  point: Vec3;
  yaw: number;
  pitch: number;
  rateYaw: number;
  ratePitch: number;
  /** 1 = al centro del mirino, 0 = al bordo della zona d'aiuto */
  close: number;
  score: number;
}

export class AimAssist {
  private track: Track | null = null;
  /** rallentamento del mouse attuale (si muove con dolcezza verso quello voluto) */
  private slowNow = 1;

  /**
   * @param strength 0..1 (impostazione)
   * @param visible si vede quel punto? (si chiede partendo dal nemico più vicino al mirino)
   */
  step(s: AssistInput, targets: readonly AssistTarget[], strength: number, dt: number, visible: (p: Vec3) => boolean): AssistResult {
    if (strength <= 0 || dt <= 0) {
      this.track = null;
      this.slowNow = 1;
      return { yaw: 0, pitch: 0, slow: 1, bendYaw: 0, bendPitch: 0 };
    }
    const was = this.track;
    const me = s.vel ?? { x: 0, y: 0, z: 0 };
    const near: Candidate[] = [];
    for (const t of targets) {
      t.points.forEach((point, index) => {
        const d0 = Math.hypot(point.x - s.eye.x, point.y - s.eye.y, point.z - s.eye.z);
        if (d0 < 1 || d0 > 170) return;
        // dove sarà quando arriva il colpo, e quanto cade il colpo
        const fly = d0 / s.bulletSpeed;
        const x = point.x + t.vel.x * fly - s.eye.x, z = point.z + t.vel.z * fly - s.eye.z, y = point.y + 0.5 * s.gravity * fly * fly - s.eye.y;
        const flat2 = Math.max(1e-6, x * x + z * z), flat = Math.sqrt(flat2);
        const yaw = Math.atan2(-x, -z), pitch = Math.atan2(y, flat);
        // come gira la direzione verso di lui, con le velocità di entrambi (derivata dell'atan2)
        const rx = t.vel.x - me.x, ry = t.vel.y - me.y, rz = t.vel.z - me.z;
        const rateYaw = (z * rx - x * rz) / flat2;
        const ratePitch = (ry * flat - (y * (x * rx + z * rz)) / flat) / (flat2 + y * y);
        const off = Math.hypot(wrap(yaw - s.yaw) * Math.cos(pitch), pitch - s.pitch);
        // zona d'aiuto: da vicino la figura è grande e la zona anche
        const cone = Math.max((2 + 4 * strength) * DEG, Math.min((6 + 8 * strength) * DEG, Math.atan(0.5 / d0) * (2 + 2 * strength)));
        const close = 1 - off / cone;
        if (close <= 0) return;
        // chi si stava già seguendo (e lo stesso punto) ha un vantaggio: la mira non salta da uno all'altro
        const same = was?.id === t.id;
        const score = close + (same ? 0.2 : 0) + (same && was?.point === index ? 0.1 : 0) - index * 0.05;
        near.push({ id: t.id, index, point, yaw, pitch, rateYaw: clamp(rateYaw, 3), ratePitch: clamp(ratePitch, 3), close, score });
      });
    }
    near.sort((a, b) => b.score - a.score);
    let best = near.slice(0, 6).find((n) => visible(n.point)) ?? null;
    let hidden = false;
    // sparito un attimo: si continua a seguirlo per poco, senza tirare
    if (!best && was && was.lost + dt < GRACE) {
      best = near.find((n) => n.id === was.id && n.index === was.point) ?? null;
      hidden = !!best;
    }

    if (!best) {
      this.track = null;
      return this.ease(1, dt, { yaw: 0, pitch: 0, bendYaw: 0, bendPitch: 0 });
    }

    // filtro: si avanza con la velocità nota e si corregge verso la misura nuova
    let track: Track;
    if (was && was.id === best.id && was.point === best.index) {
      const blend = 1 - Math.exp(-dt * 22);
      const yaw = was.yaw + best.rateYaw * dt, pitch = was.pitch + best.ratePitch * dt;
      track = {
        id: best.id, point: best.index,
        yaw: yaw + wrap(best.yaw - yaw) * blend,
        pitch: pitch + (best.pitch - pitch) * blend,
        rateYaw: best.rateYaw, ratePitch: best.ratePitch,
        lost: hidden ? was.lost + dt : 0,
      };
    } else {
      track = { id: best.id, point: best.index, yaw: best.yaw, pitch: best.pitch, rateYaw: best.rateYaw, ratePitch: best.ratePitch, lost: 0 };
    }
    this.track = track;

    const dy = wrap(track.yaw - s.yaw), dp = track.pitch - s.pitch;
    const how = s.ads ? 1 : s.firing ? 0.7 : 0.18;
    // il mouse se ne va? Si guarda il movimento del mouse "al netto" di quello del nemico:
    // chi insegue un nemico che corre non sta scappando, anche se è un po' avanti a lui
    const relYaw = s.mouseYaw - track.rateYaw * dt, relPitch = s.mousePitch - track.ratePitch * dt;
    const away = relYaw * dy + relPitch * dp < 0 && Math.hypot(relYaw, relPitch) > 0.35 * DEG;
    const grip = how * (away ? 0.15 : 1) * (hidden ? 0 : 1);
    const pull = 1 - Math.exp(-dt * 15 * strength * grip);
    let yaw = dy * pull, pitch = dp * pull;
    // insegue: lo stesso movimento del nemico visto da noi
    const follow = 0.9 * strength * how * (away ? 0.15 : 1);
    yaw += track.rateYaw * dt * follow * (1 - pull);
    pitch += track.ratePitch * dt * follow * (1 - pull);

    const most = 1.6 * strength * DEG;
    const bend = s.ads ? 1 : 0.6;
    const miss = Math.hypot(dy, dp), fix = !hidden && miss < most * 1.5 ? Math.min(1, most / Math.max(1e-6, miss)) * strength * bend : 0;
    // rallentamento: pieno con il mirino sopra, quasi niente al bordo, poco se si sta tirando via
    const want = 1 - 0.6 * strength * Math.min(1, best.close * 1.6) * (away ? 0.25 : 1) * (hidden ? 0.5 : 1);
    return this.ease(want, dt, { yaw, pitch, bendYaw: dy * fix, bendPitch: dp * fix });
  }

  /** Porta con dolcezza il rallentamento del mouse al valore voluto (si allenta più in fretta di quanto stringe). */
  private ease(want: number, dt: number, r: Omit<AssistResult, 'slow'>): AssistResult {
    const speed = want > this.slowNow ? 14 : 8;
    this.slowNow += (want - this.slowNow) * (1 - Math.exp(-dt * speed));
    return { ...r, slow: this.slowNow };
  }
}
