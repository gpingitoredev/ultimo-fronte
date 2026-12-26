/**
 * Le regole di QUATTROVENTI sopra la partita di sempre (Match): si rinasce, vince chi fa più punti
 * allo scadere, i soffi lanciano in aria, la lava scotta, e a turno su un territorio soffia la
 * burrasca, dove le eliminazioni valgono doppio.
 *
 * È logica pura a passo fisso, come il resto: nel browser la fa girare `Battle`, e si prova nei test.
 */
import { BotBrain } from '../br/bot.js';
import type { Match } from '../br/match.js';
import type { MovementParams } from '../config/movement.js';
import { DEFAULT_MOVEMENT } from '../config/movement.js';
import { Rng } from '../maps/borgo/rng.js';
import { WINDS, WIND_CENTER, edgeRadius, lavaDistance, inLava, windAt, type ArenaDef, type Jet, type Wind } from '../maps/quattroventi/index.js';
import type { Vec3 } from '../math.js';
import type { MoveState } from '../movement.js';
import { GRENADE } from '../weapons/grenade.js';
import type { NavGrid } from '../br/navgrid.js';

export const ARENA = {
  /** quota sotto cui si è caduti dall'isola */
  abyss: -4,
  /** durata della partita (s) */
  time: 240,
  /** attesa prima di rinascere (s) */
  respawn: 2.6,
  /** protezione appena rinati (s); finisce se si spara */
  shield: 1.6,
  points: { kill: 100, head: 50 },
  /** eliminazioni di fila senza cadere, e quanto valgono in più */
  streaks: [[3, 50], [5, 100], [8, 200], [12, 400]] as readonly (readonly [number, number])[],
  storm: { calm: 18, blow: 34, mult: 2 },
  lava: { damage: 26, every: 0.45, pop: 10.5 },
  pickup: { again: 18, heal: 60, radius: 1.35 },
} as const;

/** Movimento più svelto e più "in aria" di Ultimo Fronte; la gravità è la stessa (i soffi la usano). */
export const ARENA_MOVEMENT: Readonly<MovementParams> = Object.freeze({
  ...DEFAULT_MOVEMENT, runSpeed: 9.6, crouchSpeed: 4.2, airAccel: 75, airWishSpeed: 2.1, jumpSpeed: 8.6, slideBoost: 5, slideFriction: 0.9, slideDuration: 1.05, maxHorizontalSpeed: 26,
});

/** I quattro corridori: chi sono e con che cosa partono. */
export interface Runner {
  id: string;
  name: string;
  wind: Wind;
  loadout: [string, string];
  /** carattere: moltiplicatori di velocità e di danno subito */
  speed: number;
  armor: number;
}
export const RUNNERS: readonly Runner[] = [
  { id: 'brina', name: 'Brina', wind: 'tramontana', loadout: ['uf_vigie', 'uf_aigle'], speed: 1, armor: 1 },
  { id: 'duna', name: 'Duna', wind: 'scirocco', loadout: ['uf_ecume', 'uf_orne'], speed: 1.08, armor: 1.08 },
  { id: 'fronda', name: 'Fronda', wind: 'ponente', loadout: ['uf_bocage', 'uf_galet'], speed: 1.02, armor: 1 },
  { id: 'brace', name: 'Brace', wind: 'levante', loadout: ['uf_verger', 'uf_ronce'], speed: 0.96, armor: 0.86 },
];
export const getRunner = (id: string): Runner => RUNNERS.find((r) => r.id === id) ?? RUNNERS[0]!;

/** Se i piedi sono su un soffio, parte il volo. Ritorna il soffio usato. */
export function ride(m: MoveState, jets: readonly Jet[]): Jet | null {
  if (m.vel.y > 6) return null; // già in volo
  for (const j of jets) {
    if (Math.abs(m.pos.y - j.pos.y) > 0.55 || Math.hypot(m.pos.x - j.pos.x, m.pos.z - j.pos.z) > j.r) continue;
    m.vel = { ...j.vel };
    m.grounded = m.sliding = m.crouching = false;
    m.coyote = m.jumpBuffer = 0;
    // si parte dal centro: il volo arriva sempre dove deve
    m.pos.x += (j.pos.x - m.pos.x) * 0.6;
    m.pos.z += (j.pos.z - m.pos.z) * 0.6;
    return j;
  }
  return null;
}

export interface Tally {
  id: number;
  score: number;
  kills: number;
  deaths: number;
  streak: number;
  best: number;
}

export type ArenaEvent =
  /** punti presi: quanti e perché */
  | { type: 'score'; id: number; points: number; head: boolean; storm: boolean; streak: number }
  | { type: 'respawn'; id: number; pos: Vec3; yaw: number }
  | { type: 'jet'; id: number; pos: Vec3 }
  | { type: 'lava'; id: number }
  | { type: 'pickup'; id: number; index: number; kind: 'vita' | 'granate' }
  /** la burrasca comincia (o finisce: null) su un territorio */
  | { type: 'storm'; wind: Wind | null }
  | { type: 'over' };

export class Arena {
  readonly tally = new Map<number, Tally>();
  readonly events: ArenaEvent[] = [];
  time = 0;
  over = false;
  storm: Wind | null = null;
  /** secondi al prossimo cambio di burrasca */
  stormIn: number = ARENA.storm.calm;
  /** territorio che toccherà alla prossima burrasca */
  next: Wind;
  /** secondi prima che ogni raccolta ricompaia (0 = c'è) */
  readonly gone: number[];
  private readonly waiting = new Map<number, number>();
  private readonly burn = new Map<number, number>();
  private readonly shield = new Map<number, number>();
  private readonly rng: Rng;
  private leadIn = 1;

  constructor(private readonly match: Match, private readonly nav: NavGrid, readonly def: ArenaDef, seed: number, private readonly length: number = ARENA.time) {
    this.rng = new Rng(seed);
    this.next = this.rng.pick(WINDS);
    this.gone = def.pickups.map(() => 0);
    // sotto il ciglio non c'è niente: si cade subito, e i bot ne stanno alla larga come dalla lava
    match.abyss = ARENA.abyss;
    match.unsafe = (x, y, z) => Math.hypot(x, z) > edgeRadius(Math.atan2(z, x)) - 0.5 || def.lava.some((l) => y < l.y + 1.2 && y > l.y - 3 && lavaDistance(l, x, z) < l.r + 0.4);
    for (const s of match.soldiers) this.tally.set(s.id, { id: s.id, score: 0, kills: 0, deaths: 0, streak: 0, best: 0 });
  }

  get left(): number {
    return Math.max(0, this.length - this.time);
  }
  /** Classifica: punti, poi eliminazioni, poi meno cadute. */
  get table(): Tally[] {
    return [...this.tally.values()].sort((a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths || a.id - b.id);
  }
  respawnIn(id: number): number {
    return this.waiting.get(id) ?? 0;
  }
  shielded(id: number): boolean {
    return (this.shield.get(id) ?? 0) > this.time;
  }

  /** Da chiamare subito dopo `match.step`, prima che i suoi eventi vengano svuotati. */
  step(dt: number): void {
    if (this.over) return;
    this.time += dt;
    for (const e of this.match.events) if (e.type === 'kill') this.score(e.victim, e.attacker, e.head);
    this.weather(dt);
    this.lead(dt);
    for (let i = 0; i < this.gone.length; i++) this.gone[i] = Math.max(0, this.gone[i]! - dt);
    for (const s of this.match.soldiers) {
      if (!s.alive) {
        const left = (this.waiting.get(s.id) ?? ARENA.respawn) - dt;
        this.waiting.set(s.id, left);
        if (left <= 0) this.revive(s.id);
        continue;
      }
      if (this.shield.has(s.id) && (s.firedAt > this.shield.get(s.id)! - ARENA.shield || !this.shielded(s.id))) this.shield.delete(s.id);
      s.guarded = this.shielded(s.id);
      this.touch(s.id, dt);
    }
    if (this.time >= this.length) {
      this.over = true;
      this.events.push({ type: 'over' });
    }
  }

  private score(victim: number, attacker: number, head: boolean): void {
    const v = this.tally.get(victim);
    if (v) {
      v.deaths++;
      v.streak = 0;
    }
    this.waiting.set(victim, ARENA.respawn);
    const a = attacker !== victim ? this.tally.get(attacker) : undefined;
    if (!a) return;
    a.kills++;
    a.streak++;
    a.best = Math.max(a.best, a.streak);
    const p = this.match.get(attacker)!.move.pos, q = this.match.get(victim)!.move.pos;
    // conta la burrasca di chi colpisce o di chi cade: ci si può combattere anche dal bordo
    const storm = this.storm !== null && (windAt(p.x, p.z) === this.storm || windAt(q.x, q.z) === this.storm);
    const bonus = ARENA.streaks.find(([n]) => n === a.streak)?.[1] ?? 0;
    const points = (ARENA.points.kill + (head ? ARENA.points.head : 0)) * (storm ? ARENA.storm.mult : 1) + bonus;
    a.score += points;
    this.events.push({ type: 'score', id: attacker, points, head, storm, streak: bonus ? a.streak : 0 });
  }

  private weather(dt: number): void {
    this.stormIn -= dt;
    if (this.stormIn > 0) return;
    if (this.storm) {
      this.next = this.rng.pick(WINDS.filter((w) => w !== this.storm));
      this.storm = null;
      this.stormIn = ARENA.storm.calm;
    } else {
      this.storm = this.next;
      this.stormIn = ARENA.storm.blow;
    }
    this.events.push({ type: 'storm', wind: this.storm });
  }

  /** Ogni tanto dà ai bot una meta: la burrasca, oppure un soffio da prendere al volo. */
  private lead(dt: number): void {
    this.leadIn -= dt;
    if (this.leadIn > 0) return;
    this.leadIn = 3;
    for (const s of this.match.soldiers) {
      if (!(s.bot instanceof BotBrain)) continue;
      const r = this.rng.next();
      if (this.storm && r < 0.5) s.bot.lure = { ...WIND_CENTER[this.storm], r: 11 };
      else if (r < 0.75) {
        const j = this.rng.pick(this.def.jets).pos;
        s.bot.lure = { x: j.x, z: j.z, r: 0 };
      } else s.bot.lure = null;
    }
  }

  /** Soffi, lava e raccolte per chi è in piedi. */
  private touch(id: number, dt: number): void {
    const s = this.match.get(id)!, m = s.move;
    if (ride(m, this.def.jets)) {
      this.events.push({ type: 'jet', id, pos: { ...m.pos } });
      // atterrerà altrove: la strada che seguiva non vale più
      if (s.bot instanceof BotBrain) s.bot.wake();
      s.riding = true;
    }
    const cool = Math.max(0, (this.burn.get(id) ?? 0) - dt);
    this.burn.set(id, cool);
    const l = inLava(this.def.lava, m.pos);
    if (l && cool <= 0) {
      this.burn.set(id, ARENA.lava.every);
      m.pos.y = Math.max(m.pos.y, l.y);
      m.vel.y = ARENA.lava.pop; // la lava ti sputa in aria: c'è il tempo di uscirne
      m.grounded = m.sliding = false;
      this.events.push({ type: 'lava', id });
      this.match.damage(id, ARENA.lava.damage, -1, 'zona', { ...m.pos }, 'lava');
    }
    for (let i = 0; i < this.def.pickups.length; i++) {
      const p = this.def.pickups[i]!;
      if (this.gone[i]! > 0 || Math.abs(p.pos.y - m.pos.y) > 1.4 || Math.hypot(p.pos.x - m.pos.x, p.pos.z - m.pos.z) > ARENA.pickup.radius) continue;
      if (p.kind === 'vita') {
        if (s.health >= 100) continue;
        s.health = Math.min(100, s.health + ARENA.pickup.heal);
      } else {
        if (s.grenades >= GRENADE.max) continue;
        s.grenades = Math.min(GRENADE.max, s.grenades + 1);
      }
      this.gone[i] = ARENA.pickup.again;
      this.events.push({ type: 'pickup', id, index: i, kind: p.kind });
    }
  }

  /** Punto di rinascita: lontano dagli avversari, e se si può nascosto. */
  private place(id: number): Vec3 {
    const foes = this.match.soldiers.filter((o) => o.alive && o.id !== id);
    let best: Vec3 | null = null, rank = -Infinity;
    for (let i = 0; i < 22; i++) {
      const p = this.nav.point(this.nav.walkable[Math.floor(this.rng.next() * this.nav.walkable.length)]!);
      if (this.def.jets.some((j) => Math.hypot(j.pos.x - p.x, j.pos.z - p.z) < 3)) continue;
      const near = Math.min(60, ...foes.map((f) => Math.hypot(f.move.pos.x - p.x, f.move.pos.z - p.z)));
      const seen = foes.some((f) => Math.hypot(f.move.pos.x - p.x, f.move.pos.z - p.z) < 45 && this.match.lineOfSight(this.match.eye(f), { x: p.x, y: p.y + 1.4, z: p.z }));
      const r = Math.min(near, 34) - (seen ? 22 : 0) + this.rng.next() * 6;
      if (r > rank) { rank = r; best = p; }
    }
    return { x: best!.x, y: best!.y + 0.1, z: best!.z };
  }

  private revive(id: number): void {
    const pos = this.place(id), yaw = Math.atan2(pos.x, pos.z); // si guarda verso il centro
    this.waiting.delete(id);
    this.match.respawn(id, pos, yaw);
    this.shield.set(id, this.time + ARENA.shield);
    this.events.push({ type: 'respawn', id, pos, yaw });
  }
}
