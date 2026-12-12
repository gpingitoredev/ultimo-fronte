/**
 * Mitragliatrici fisse con un ritmo che si impara a leggere.
 *
 *   1. il mitragliere vede qualcuno allo scoperto e apre il fuoco LONTANO da lui;
 *   2. la fila di spruzzi nella sabbia gli corre incontro per `warn` secondi: è il preavviso;
 *   3. se è ancora allo scoperto la raffica lo prende (`beat` secondi);
 *   4. pausa per raffreddare la canna (`rest`): è il momento di muoversi.
 *
 * I proiettili sono veri: chi sta dietro un riparo non può essere colpito. Le postazioni che non
 * hanno nessuno da prendere di mira battono altri punti della spiaggia, così la battaglia non tace.
 */
import type { BotCommand, BotSenses, Brain, Difficulty } from '../br/bot.js';
import type { Vec3 } from '../math.js';
import { Rng } from '../maps/borgo/rng.js';
import type { Area } from './mission.js';

export interface GunDef {
  /** gruppo, per gli obiettivi "elimina" */
  group: string;
  x: number;
  z: number;
  /** direzione di tiro (yaw di gioco: 0 = nord, -Z) */
  yaw: number;
  /** semiampiezza del settore di tiro (radianti) */
  arc: number;
}

interface Rhythm {
  warn: number;
  beat: number;
  rest: number;
  /** ritardo con cui la raffica insegue chi corre (s) */
  lag: number;
  /** quante postazioni insieme possono puntare chi gioca */
  onPrey: number;
  damageMul: number;
}

export const RHYTHM: Record<Difficulty, Rhythm> = {
  recluta: { warn: 2.4, beat: 1.1, rest: 4.2, lag: 0.5, onPrey: 1, damageMul: 0.22 },
  veterano: { warn: 2.0, beat: 1.4, rest: 3.4, lag: 0.4, onPrey: 1, damageMul: 0.42 },
  eroe: { warn: 1.4, beat: 1.8, rest: 2.0, lag: 0.24, onPrey: 2, damageMul: 0.65 },
};

/** Tutte le postazioni della missione: si dividono i bersagli. */
export class Battery {
  readonly rhythm: Rhythm;
  private readonly aiming = new Set<GunnerBrain>();
  /** quante postazioni al massimo possono occuparsi di chi gioca in questo tratto (sotto il muro: una) */
  limit = Infinity;

  /**
   * @param prey numero di chi gioca
   * @param ghosts zone da battere quando non c'è nessuno da colpire
   * @param ease 1 = normale; di più = più lente (dopo tante cadute nello stesso tratto)
   */
  constructor(difficulty: Difficulty, readonly prey: number, readonly ghosts: readonly Area[], readonly ease = 1) {
    const r = RHYTHM[difficulty];
    this.rhythm = { ...r, warn: r.warn * ease, rest: r.rest * ease, onPrey: ease > 1 ? 1 : r.onPrey, damageMul: r.damageMul / ease };
  }

  claim(g: GunnerBrain): boolean {
    if (this.aiming.has(g)) return true;
    if (this.aiming.size >= Math.min(this.limit, this.rhythm.onPrey)) return false;
    this.aiming.add(g);
    return true;
  }

  release(g: GunnerBrain): void {
    this.aiming.delete(g);
  }
}

const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
const CLOSE = 24;

export class GunnerBrain implements Brain {
  readonly skill: { damageMul: number };
  yaw: number;
  pitch = -0.15;
  phase: 'rest' | 'warn' | 'beat' = 'rest';
  /** chi ha nel mirino (null = batte un punto qualsiasi) */
  target: number | null = null;
  private t: number;
  private look = 0;
  private aim: Vec3 = { x: 0, y: 0, z: 0 };
  private offset = { x: 0, z: 0 };

  constructor(private readonly def: GunDef, private readonly battery: Battery, private readonly rng: Rng) {
    this.skill = { damageMul: battery.rhythm.damageMul };
    this.yaw = def.yaw;
    this.t = 0.6 + rng.next() * battery.rhythm.rest;
  }

  /** Colpi vicini alla feritoia: il mitragliere abbassa la testa per un po'. */
  suppress(seconds: number): void {
    this.phase = 'rest';
    this.target = null;
    this.t = Math.max(this.t, seconds);
    this.battery.release(this);
  }

  think(s: BotSenses, dt: number): BotCommand {
    const r = this.battery.rhythm, me = s.self;
    this.t -= dt;
    this.look -= dt;
    let target = s.others.find((o) => o.id === this.target);

    if (this.phase === 'rest') {
      if (this.t <= 0 && this.look <= 0) {
        this.look = 0.25;
        target = this.choose(s);
        this.target = target?.id ?? null;
        const ghost = target ? null : this.ghost(me.pos, s);
        const p = target?.pos ?? ghost;
        if (p) {
          this.phase = 'warn';
          this.exposedNow = target !== undefined;
          this.t = r.warn;
          this.aim = { ...p };
          // la fila di spruzzi parte di lato e un po' corta, poi corre verso il bersaglio
          const side = this.rng.next() < 0.5 ? -1 : 1, dx = p.x - me.pos.x, dz = p.z - me.pos.z, d = Math.hypot(dx, dz) || 1;
          const wide = Math.min(13, 4 + d * 0.05) * side, short = Math.min(9, d * 0.12);
          this.offset = { x: (-dz / d) * wide - (dx / d) * short, z: (dx / d) * wide - (dz / d) * short };
        }
      }
    } else {
      // se il bersaglio sparisce dietro un riparo, la raffica finisce dove l'ha visto l'ultima volta
      if (target && this.look <= 0) {
        this.look = 0.1;
        this.exposedNow = this.exposed(s, target);
      }
      if (target && this.exposedNow) this.follow(target.pos, dt / r.lag);
      if (this.t <= 0) {
        if (this.phase === 'warn') {
          this.phase = 'beat';
          this.t = r.beat;
        } else {
          this.phase = 'rest';
          this.t = r.rest * (0.8 + this.rng.next() * 0.4);
          this.target = null;
          this.battery.release(this);
        }
      }
    }

    const firing = this.phase !== 'rest';
    if (firing) {
      const k = this.phase === 'warn' ? 1 - smooth(1 - this.t / r.warn) : 0;
      const x = this.aim.x + this.offset.x * k, z = this.aim.z + this.offset.z * k;
      const d = Math.hypot(x - me.eye.x, z - me.eye.z), fall = 0.5 * 9.8 * (d / 760) ** 2;
      // mentre avvicina il tiro mira a terra (spruzzi), poi al corpo
      const y = this.aim.y + 0.15 + 0.6 * (1 - k) + fall;
      const wantYaw = Math.atan2(-(x - me.eye.x), -(z - me.eye.z));
      const turn = 2.4 * dt;
      this.yaw += Math.max(-turn, Math.min(turn, angle(wantYaw - this.yaw)));
      this.pitch = Math.atan2(y - me.eye.y, d);
      // non spara finché la canna non è girata dalla parte giusta
      const ready = Math.abs(angle(wantYaw - this.yaw)) < 0.06;
      return this.command(ready);
    }
    return this.command(false);
  }

  private exposedNow = false;
  private exposed(s: BotSenses, o: { pos: Vec3; crouch: number }): boolean {
    const at = (h: number) => s.lineOfSight(s.self.eye, { x: o.pos.x, y: o.pos.y + h, z: o.pos.z });
    // basta che si vedano petto o gambe: la testa da sola, da lontano, non la nota nessuno
    return at(1.15 - o.crouch * 0.45) || at(0.45);
  }

  private follow(p: Vec3, k: number): void {
    const a = 1 - Math.exp(-k);
    this.aim.x += (p.x - this.aim.x) * a;
    this.aim.y += (p.y - this.aim.y) * a;
    this.aim.z += (p.z - this.aim.z) * a;
  }

  private inArc(p: { x: number; z: number }, from: Vec3): boolean {
    const d = Math.hypot(p.x - from.x, p.z - from.z);
    return d < CLOSE || Math.abs(angle(Math.atan2(-(p.x - from.x), -(p.z - from.z)) - this.def.yaw)) < this.def.arc;
  }

  /** Chi gioca ha la precedenza, ma solo poche postazioni alla volta possono occuparsene. */
  private choose(s: BotSenses): BotSenses['others'][number] | undefined {
    const seen = s.others.filter((o) => this.inArc(o.pos, s.self.pos) && this.exposed(s, o));
    const prey = seen.find((o) => o.id === this.battery.prey);
    if (prey && this.battery.claim(this)) return prey;
    const rest = seen.filter((o) => o.id !== this.battery.prey);
    return rest.length && this.rng.next() < 0.6 ? this.rng.pick(rest) : undefined;
  }

  /** Un punto della spiaggia da battere, lontano da tutti: rumore e spruzzi, senza pericolo. */
  private ghost(from: Vec3, s: BotSenses): Vec3 | null {
    for (let i = 0; i < 8; i++) {
      if (!this.battery.ghosts.length) return null;
      const g = this.rng.pick(this.battery.ghosts);
      const a = this.rng.next() * Math.PI * 2, r = Math.sqrt(this.rng.next()) * g.r;
      const p = { x: g.x + Math.cos(a) * r, y: 0.6, z: g.z + Math.sin(a) * r };
      if (this.inArc(p, from) && s.others.every((o) => Math.hypot(o.pos.x - p.x, o.pos.z - p.z) > 16)) return p;
    }
    return null;
  }

  private command(trigger: boolean): BotCommand {
    return {
      move: { forward: 0, right: 0, yaw: this.yaw, jump: false, crouch: false, aim: true },
      yaw: this.yaw, pitch: this.pitch, trigger, ads: true, reload: false, switchWeapon: false,
    };
  }
}
