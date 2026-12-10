/**
 * La zona del battle royale: un cerchio sicuro che si restringe a fasi.
 *
 * Ogni fase: attesa (il prossimo cerchio è già visibile sulla mappa) → restringimento
 * (centro e raggio scivolano verso il nuovo cerchio). Fuori dal cerchio si perde vita,
 * sempre di più nelle fasi finali. Il nuovo cerchio sta sempre tutto dentro il vecchio.
 *
 * Logica pura e deterministica (dato il seme): girerà uguale anche sul server.
 */
import { Rng } from '../maps/borgo/rng.js';

export interface ZonePhase {
  /** secondi di attesa prima di restringersi */
  wait: number;
  /** secondi per restringersi */
  shrink: number;
  /** raggio finale come frazione del raggio precedente */
  factor: number;
  /** danno al secondo fuori dalla zona durante questa fase */
  dps: number;
}

/**
 * Fasi pensate per una partita veloce (circa 3 minuti) su una mappa di 150 m con 12 soldati:
 * la zona spinge i sopravvissuti uno verso l'altro.
 */
export const ZONE_PHASES: readonly ZonePhase[] = [
  { wait: 30, shrink: 25, factor: 0.62, dps: 3 },
  { wait: 22, shrink: 22, factor: 0.55, dps: 5 },
  { wait: 18, shrink: 18, factor: 0.5, dps: 8 },
  { wait: 15, shrink: 15, factor: 0.45, dps: 12 },
  { wait: 12, shrink: 18, factor: 0.0, dps: 20 },
];

export interface Circle {
  x: number;
  z: number;
  r: number;
}

export type ZoneStage = 'wait' | 'shrink' | 'closed';

export class Zone {
  /** cerchio attuale (quello che fa danno) */
  readonly current: Circle;
  /** prossimo cerchio (dove andrà a finire) */
  readonly next: Circle;
  private from: Circle;
  phase = 0;
  stage: ZoneStage = 'wait';
  /** secondi trascorsi nello stadio attuale */
  timer = 0;
  private readonly rng: Rng;

  constructor(
    start: Circle,
    seed: number,
    readonly phases: readonly ZonePhase[] = ZONE_PHASES,
    /** il centro del cerchio finale deve stare in un punto valido (es. non in mare) */
    private readonly valid: (x: number, z: number) => boolean = () => true,
  ) {
    this.rng = new Rng(seed);
    this.current = { ...start };
    this.from = { ...start };
    this.next = this.pickNext(start, phases[0]!.factor);
  }

  /** Il prossimo cerchio: raggio ridotto, centro a caso purché tutto dentro quello attuale. */
  private pickNext(c: Circle, factor: number): Circle {
    const r = c.r * factor;
    const room = c.r - r;
    for (let i = 0; i < 30; i++) {
      const a = this.rng.next() * Math.PI * 2;
      const d = Math.sqrt(this.rng.next()) * room;
      const x = c.x + Math.cos(a) * d;
      const z = c.z + Math.sin(a) * d;
      if (this.valid(x, z)) return { x, z, r };
    }
    return { x: c.x, z: c.z, r };
  }

  get phaseDef(): ZonePhase {
    return this.phases[Math.min(this.phase, this.phases.length - 1)]!;
  }

  /** Secondi al prossimo cambio (fine attesa o fine restringimento). */
  get timeLeft(): number {
    if (this.stage === 'closed') return 0;
    const p = this.phaseDef;
    return (this.stage === 'wait' ? p.wait : p.shrink) - this.timer;
  }

  /** Danno al secondo per chi è fuori. */
  get dps(): number {
    return this.phaseDef.dps;
  }

  step(dt: number): void {
    // il tempo che avanza a fine stadio passa a quello successivo (passi lunghi compresi)
    let left = dt;
    while (left > 0 && this.stage !== 'closed') {
      const p = this.phaseDef;
      const len = this.stage === 'wait' ? p.wait : p.shrink;
      const used = Math.min(left, len - this.timer);
      this.timer += used;
      left -= used;
      if (this.stage === 'shrink') this.applyShrink(Math.min(1, this.timer / p.shrink));
      if (this.timer < len) break;
      this.timer = 0;
      if (this.stage === 'wait') {
        this.stage = 'shrink';
        this.from = { ...this.current };
        continue;
      }
      // restringimento finito: fase successiva
      this.phase++;
      if (this.phase >= this.phases.length) {
        this.stage = 'closed';
        return;
      }
      this.stage = 'wait';
      Object.assign(this.next, this.pickNext(this.current, this.phaseDef.factor));
    }
  }

  /** Il bordo scivola a velocità costante dal cerchio di partenza al successivo. */
  private applyShrink(k: number): void {
    this.current.x = this.from.x + (this.next.x - this.from.x) * k;
    this.current.z = this.from.z + (this.next.z - this.from.z) * k;
    this.current.r = this.from.r + (this.next.r - this.from.r) * k;
  }

  /** Distanza dal bordo (positiva = fuori). */
  outside(x: number, z: number): number {
    return Math.hypot(x - this.current.x, z - this.current.z) - this.current.r;
  }

  isInside(x: number, z: number): boolean {
    return this.outside(x, z) <= 0;
  }

  /** Durata totale fino alla chiusura (secondi). */
  get totalTime(): number {
    return this.phases.reduce((s, p) => s + p.wait + p.shrink, 0);
  }
}
