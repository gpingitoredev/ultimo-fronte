/**
 * Il "cervello" di un bot: decide dove andare, chi attaccare, dove mirare e quando sparare.
 *
 * Gioca con le stesse regole del giocatore: produce gli stessi comandi (movimento, visuale,
 * grilletto, mira, ricarica) che produrrebbero tastiera e mouse. Non bara: vede solo chi è
 * davvero in linea di vista e dentro il suo campo visivo, reagisce con un ritardo, la mira
 * parte imprecisa e migliora tenendo il bersaglio, e deve compensare il rinculo.
 *
 * Tre livelli: recluta, veterano, eroe.
 */
import type { Vec3 } from '../math.js';
import type { MoveInput } from '../movement.js';
import type { Rng } from '../maps/borgo/rng.js';
import type { NavGrid, NavPoint } from './navgrid.js';
import type { Zone } from './zone.js';

export type Difficulty = 'recluta' | 'veterano' | 'eroe';

export interface BotSkill {
  /** secondi tra il vedere un nemico e il primo colpo */
  reaction: number;
  /** velocità massima di rotazione della visuale (°/s) */
  turnSpeed: number;
  /** errore di mira iniziale (°) */
  aimError: number;
  /** tempo in cui l'errore si dimezza tenendo il bersaglio (s) */
  aimSettle: number;
  /** errore minimo che resta (tremolio, °) */
  aimFloor: number;
  /** quanto compensa il rinculo (0..1) */
  recoilControl: number;
  /** distanza massima a cui nota un nemico (m) */
  viewRange: number;
  /** semiampiezza del campo visivo (°) */
  fov: number;
  /** probabilità di mirare alla testa invece che al petto */
  headshot: number;
  /** quanto in fretta nota chi entra nel suo campo visivo (1 = normale) */
  spotSpeed: number;
  /** velocità dei passi laterali in combattimento (frazione della corsa) */
  strafeSpeed: number;
  /** probabilità di restare fermo a sparare invece di spostarsi */
  standStill: number;
  /** ritardo (s) con cui insegue un bersaglio che si muove: chi si sposta viene mancato */
  trackLag: number;
  /** moltiplicatore del danno dei suoi colpi sui giocatori umani (livelli facili) */
  damageMul: number;
}

export const SKILLS: Record<Difficulty, BotSkill> = {
  recluta: { reaction: 1.0, turnSpeed: 150, aimError: 11, aimSettle: 1.5, aimFloor: 2.6, recoilControl: 0.1, viewRange: 55, fov: 50, headshot: 0.02, spotSpeed: 0.45, strafeSpeed: 0.3, standStill: 0.55, trackLag: 0.28, damageMul: 0.55 },
  veterano: { reaction: 0.7, turnSpeed: 220, aimError: 7.5, aimSettle: 1.05, aimFloor: 1.7, recoilControl: 0.3, viewRange: 75, fov: 60, headshot: 0.06, spotSpeed: 0.7, strafeSpeed: 0.36, standStill: 0.4, trackLag: 0.18, damageMul: 0.75 },
  eroe: { reaction: 0.45, turnSpeed: 320, aimError: 5, aimSettle: 0.7, aimFloor: 1.0, recoilControl: 0.55, viewRange: 100, fov: 70, headshot: 0.14, spotSpeed: 1.0, strafeSpeed: 0.45, standStill: 0.25, trackLag: 0.1, damageMul: 1 },
};

const DEG = Math.PI / 180;

/** Quello che un bot sa del mondo in questo momento. */
export interface BotSenses {
  self: { id: number; pos: Vec3; vel: Vec3; eye: Vec3; yaw: number; pitch: number; grounded: boolean; health: number };
  /** soldati vivi (escluso se stesso) */
  others: { id: number; pos: Vec3; vel: Vec3; crouch: number }[];
  /** linea di vista libera tra due punti */
  lineOfSight(a: Vec3, b: Vec3): boolean;
  zone: Zone;
  nav: NavGrid;
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean;
  /** stato dell'arma in mano */
  weapon: { ammo: number; magazine: number; reserve: number; reloading: boolean; range: number; auto: boolean; rpm: number; recoilPitch: number; recoilYaw: number; scope: boolean };
  /** chi ci ha colpito di recente (id) e da dove */
  hurtBy: { id: number; from: Vec3 } | null;
  /** spari sentiti (posizione del tiratore) */
  heard: Vec3[];
  /** posizioni dei compagni di squadra vivi */
  mates?: Vec3[];
}

/** Comandi prodotti dal bot per questo passo. */
export interface BotCommand {
  move: MoveInput;
  /** visuale (senza rinculo: lo aggiunge l'arma) */
  yaw: number;
  pitch: number;
  trigger: boolean;
  ads: boolean;
  reload: boolean;
  /** passare all'altra arma */
  switchWeapon: boolean;
}

/** Chi decide per un soldato: un bot, un mitragliere, un compagno di squadra. */
export interface Brain {
  readonly skill: { damageMul: number };
  yaw: number;
  pitch: number;
  think(s: BotSenses, dt: number): BotCommand;
}

/** Posto assegnato a un compagno di squadra: ci va, si abbassa e guarda da quella parte. */
export interface Post {
  x: number;
  z: number;
  /** direzione da guardare quando è fermo */
  yaw: number;
  crouch: boolean;
}

type Mode = 'roam' | 'combat' | 'search';

/** Posto da sorvegliare: centro e raggio (m). */
export interface Guard {
  x: number;
  z: number;
  r: number;
}

export class BotBrain implements Brain {
  mode: Mode = 'roam';
  targetId: number | null = null;
  private route: NavPoint[] = [];
  private routeGoal: NavPoint | null = null;
  private repath = 0;
  private stuck = 0;
  private lastPos: Vec3 = { x: 0, y: 0, z: 0 };
  private perceive = 0;
  private reactionLeft = 0;
  private errYaw = 0;
  private errPitch = 0;
  private aimHead = false;
  private lastSeen: Vec3 | null = null;
  private lostFor = 0;
  private strafe = 1;
  private strafeTimer = 0;
  private burst = 0;
  private pause = 0;
  private semiHeld = false;
  private crouchHold = 0;
  private jumpCool = 0;
  /** quanto ha "messo a fuoco" ciascun soldato visibile (1 = notato) */
  private readonly spot = new Map<number, number>();
  private walkTimer = 0;
  private walking = false;
  private hold = 0;
  private readonly moveDir = { x: 0, z: 0 };
  private held = false;
  yaw = 0;
  pitch = 0;
  private guard: Guard | null = null;
  private hunter = false;
  /** compagno di squadra: dove stare (lo decide la squadra, vedi campaign/squad.ts) */
  post: Post | null = null;

  constructor(
    readonly skill: BotSkill,
    private readonly rng: Rng,
    staggerSeed: number,
  ) {
    this.perceive = (staggerSeed % 6) / 60; // le "occhiate" dei bot non cadono tutte sullo stesso passo
    // a inizio partita ognuno si orienta per un po' prima di muoversi
    this.hold = 8 + rng.next() * 17;
    this.held = true;
  }

  /**
   * Campagna: niente attesa iniziale. Con un posto di guardia il bot non se ne allontana;
   * senza, dà la caccia a chi gioca.
   */
  enlist(guard: Guard | null): void {
    this.guard = guard;
    this.hunter = !guard;
    this.hold = guard ? 1 + this.rng.next() * 3 : 0;
  }

  /** Arena: punto che attira chi è in giro (la burrasca); null = dove capita. */
  lure: { x: number; z: number; r: number } | null = null;
  /** Arena: nessuna attesa iniziale e soste brevi, si cerca sempre lo scontro. */
  eager = false;
  /** Rinato: dimentica tutto quello che stava facendo. */
  wake(): void {
    this.hold = 0;
    this.held = false;
    this.route = [];
    this.routeGoal = null;
    this.lastSeen = null;
    this.targetId = null;
    this.mode = 'roam';
    this.spot.clear();
  }

  /** Oltre questa distanza dal suo posto, chi è di guardia torna indietro. */
  private strayed(p: { x: number; z: number }): boolean {
    const g = this.guard;
    return g !== null && Math.hypot(p.x - g.x, p.z - g.z) > g.r;
  }

  think(s: BotSenses, dt: number): BotCommand {
    const me = s.self;
    const cmd: BotCommand = {
      move: { forward: 0, right: 0, yaw: this.yaw, jump: false, crouch: false, aim: false },
      yaw: this.yaw,
      pitch: this.pitch,
      trigger: false,
      ads: false,
      reload: false,
      switchWeapon: false,
    };
    this.jumpCool = Math.max(0, this.jumpCool - dt);

    // --- percezione: 10 volte al secondo
    this.perceive -= dt;
    if (this.perceive <= 0) {
      this.perceive = 0.1;
      this.look(s);
    }

    const target = this.targetId !== null ? s.others.find((o) => o.id === this.targetId) ?? null : null;
    if (this.targetId !== null && !target) this.dropTarget();

    let wantDir: { x: number; z: number } | null = null;
    let lookAt: Vec3 | null = null;
    let speedScale = 1;

    if (this.mode === 'combat' && target) {
      const tp = this.aimPoint(target);
      const dist = Math.hypot(tp.x - me.eye.x, tp.z - me.eye.z);
      lookAt = tp;
      // tenere il bersaglio rende la mira più precisa (l'errore si dimezza ogni aimSettle secondi)
      const decay = Math.pow(0.5, dt / this.skill.aimSettle);
      this.errYaw = this.errYaw * decay + (this.rng.next() - 0.5) * this.skill.aimFloor * DEG * 0.6;
      this.errPitch = this.errPitch * decay + (this.rng.next() - 0.5) * this.skill.aimFloor * DEG * 0.4;
      // movimento in combattimento: passi laterali, avvicinarsi se lontano, indietreggiare se troppo vicino
      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) {
        // passo laterale lento o fermo a sparare, per tratti di 1-2 secondi (niente scatti a zig-zag)
        this.strafe = this.rng.next() < this.skill.standStill ? 0 : this.rng.next() < 0.5 ? -1 : 1;
        this.strafeTimer = 1 + this.rng.next() * 1.2;
        this.crouchHold = dist > 25 && this.rng.next() < 0.35 ? 1.2 + this.rng.next() : 0;
      }
      const fx = (tp.x - me.pos.x) / Math.max(dist, 0.01), fz = (tp.z - me.pos.z) / Math.max(dist, 0.01);
      const ideal = Math.min(s.weapon.range * 0.6, 35);
      let along = dist > Math.max(ideal * 1.4, s.weapon.range * 0.8) ? 1 : dist > ideal * 1.4 ? 0.5 : dist < Math.min(6, ideal * 0.5) ? -0.8 : 0;
      if (s.weapon.reloading) along = -0.6;
      wantDir = { x: fx * along - fz * this.strafe, z: fz * along + fx * this.strafe };
      if (along > 0 && dist > s.weapon.range * 0.8) {
        // lontano: avvicinarsi seguendo la griglia
        const step = this.follow(s, target.pos, dt);
        if (step) wantDir = { x: step.x + -fz * this.strafe * 0.3, z: step.z + fx * this.strafe * 0.3 };
      }
      if (this.strayed(me.pos)) {
        // di guardia: si combatte dal proprio posto, senza inseguire
        const g = this.guard!;
        const l = Math.hypot(g.x - me.pos.x, g.z - me.pos.z) || 1;
        wantDir = { x: (g.x - me.pos.x) / l, z: (g.z - me.pos.z) / l };
      }
      if (this.post) {
        // in squadra si spara dal proprio posto; se è lontano prima ci si arriva
        const l = Math.hypot(this.post.x - me.pos.x, this.post.z - me.pos.z);
        wantDir = l > 1.5 ? this.follow(s, { x: this.post.x, y: me.pos.y, z: this.post.z }, dt) : null;
        along = l > 1.5 ? 1 : 0;
        this.crouchHold = l > 1.5 ? 0 : this.post.crouch ? 0.2 : 0;
      }
      // in combattimento si muove come un soldato che spara: piano (2,5-4 m/s), di corsa solo per avvicinarsi
      speedScale = along > 0.9 ? 0.6 : this.skill.strafeSpeed;
      cmd.ads = dist > 12 && !s.weapon.reloading;
      if (this.crouchHold > 0) {
        this.crouchHold -= dt;
        cmd.move.crouch = true;
        wantDir = null;
      }
      // sparare: solo dopo il tempo di reazione, con il bersaglio quasi al centro e a tiro
      this.reactionLeft -= dt;
      const want = anglesTo(me.eye, tp);
      const off = Math.hypot(angDiff(want.yaw + this.errYaw, this.yaw), want.pitch + this.errPitch - this.pitch);
      const onTarget = off < Math.max(2.5 * DEG, Math.atan2(0.35, dist));
      if (this.reactionLeft <= 0 && onTarget && dist < s.weapon.range * 0.85 && s.weapon.ammo > 0 && !s.weapon.reloading) {
        cmd.trigger = this.triggerPattern(s, dist, dt);
      }
      if (s.weapon.ammo === 0 && !s.weapon.reloading) {
        if (s.weapon.reserve > 0) cmd.reload = true;
        else cmd.switchWeapon = true;
      }
    } else {
      if (this.post) {
        const p = this.post;
        const l = Math.hypot(p.x - me.pos.x, p.z - me.pos.z);
        this.mode = 'roam';
        if (l > 0.9) {
          wantDir = this.follow(s, { x: p.x, y: me.pos.y, z: p.z }, dt);
          speedScale = l > 4 ? 1 : 0.55;
        } else {
          cmd.move.crouch = p.crouch;
          lookAt = { x: me.eye.x - Math.sin(p.yaw) * 20, y: me.eye.y, z: me.eye.z - Math.cos(p.yaw) * 20 };
        }
        if (s.weapon.ammo < s.weapon.magazine * 0.5 && s.weapon.reserve > 0 && !s.weapon.reloading) cmd.reload = true;
      } else if (this.mode === 'search' && this.lastSeen) {
        this.lostFor += dt;
        const step = this.strayed(me.pos) ? null : this.follow(s, this.lastSeen, dt);
        wantDir = step;
        lookAt = { x: this.lastSeen.x, y: this.lastSeen.y + 1.4, z: this.lastSeen.z };
        if (this.lostFor > 6 || Math.hypot(this.lastSeen.x - me.pos.x, this.lastSeen.z - me.pos.z) < 2) {
          this.mode = 'roam';
          this.lastSeen = null;
        }
      } else {
        this.mode = 'roam';
        wantDir = this.roam(s, dt);
        // in giro senza nemici: a tratti si cammina, a tratti si corre (fuori zona si corre sempre)
        this.walkTimer -= dt;
        if (this.walkTimer <= 0) {
          this.walking = this.rng.next() < 0.75;
          this.walkTimer = 3 + this.rng.next() * 6;
        }
        const safe = s.zone.outside(me.pos.x, me.pos.z) < -8;
        speedScale = this.eager ? 1 : this.walking && safe ? 0.4 : safe ? 0.75 : 0.9;
        // ogni tanto si ferma e si guarda attorno
        if (this.hold > 0) {
          this.hold -= dt;
          wantDir = null;
          this.yaw += Math.sin(this.hold * 1.3) * dt * 0.9;
        } else if (safe && !this.eager && this.rng.next() < dt / 9) this.hold = 2 + this.rng.next() * 4;
        // ricarica con calma quando non c'è nessuno
        if (s.weapon.ammo < s.weapon.magazine * 0.5 && s.weapon.reserve > 0 && !s.weapon.reloading) cmd.reload = true;
        if (s.weapon.ammo === 0 && s.weapon.reserve === 0) cmd.switchWeapon = true;
      }
      // chi ci ha colpito senza essere visto: ci si gira verso di lui
      if (s.hurtBy) lookAt = { x: s.hurtBy.from.x, y: s.hurtBy.from.y + 1.4, z: s.hurtBy.from.z };
      else if (!this.post && s.heard.length && this.rng.next() < 0.02) {
        const h = s.heard[0]!;
        this.mode = 'search';
        this.lastSeen = { ...h };
        this.lostFor = 3;
      }
      if (!lookAt && wantDir && (wantDir.x || wantDir.z)) lookAt = { x: me.eye.x + wantDir.x * 10, y: me.eye.y - 0.4, z: me.eye.z + wantDir.z * 10 };
    }

    // --- visuale: ruota verso il punto con velocità limitata
    if (lookAt) {
      const want = anglesTo(me.eye, lookAt);
      const ty = want.yaw + (this.mode === 'combat' ? this.errYaw : 0);
      const tp = want.pitch + (this.mode === 'combat' ? this.errPitch : 0);
      const maxTurn = this.skill.turnSpeed * DEG * dt;
      this.yaw += clamp(angDiff(ty, this.yaw), -maxTurn, maxTurn);
      this.pitch += clamp(tp - this.pitch, -maxTurn, maxTurn);
    }
    // compensazione del rinculo (parziale, secondo l'abilità)
    cmd.yaw = this.yaw - s.weapon.recoilYaw * DEG * this.skill.recoilControl;
    cmd.pitch = this.pitch - s.weapon.recoilPitch * DEG * this.skill.recoilControl;

    // --- movimento: la direzione cambia con gradualità (niente inversioni istantanee)
    if (wantDir) {
      const l = Math.hypot(wantDir.x, wantDir.z);
      if (l > 1e-3) {
        const k = 1 - Math.exp(-dt * 5);
        this.moveDir.x += (wantDir.x / l - this.moveDir.x) * k;
        this.moveDir.z += (wantDir.z / l - this.moveDir.z) * k;
        wantDir = Math.hypot(this.moveDir.x, this.moveDir.z) > 0.15 ? { ...this.moveDir } : null;
      } else {
        wantDir = null;
        this.moveDir.x *= 0.8;
        this.moveDir.z *= 0.8;
      }
    } else {
      this.moveDir.x *= 0.8;
      this.moveDir.z *= 0.8;
    }
    // direzione voluta → avanti/destra rispetto alla visuale
    if (wantDir) {
      const len = Math.hypot(wantDir.x, wantDir.z);
      if (len > 1e-3) {
        const dx = wantDir.x / len, dz = wantDir.z / len;
        const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw);
        cmd.move.forward = dx * -sn + dz * -cs;
        cmd.move.right = dx * cs + dz * -sn;
        // la direzione viene normalizzata dal movimento: la velocità si regola con speedMul
        cmd.move.speedMul = speedScale;
      }
    }
    cmd.move.yaw = this.yaw;
    cmd.move.aim = cmd.ads;

    // --- bloccato contro qualcosa: salto e nuovo percorso
    const moved = Math.hypot(me.pos.x - this.lastPos.x, me.pos.z - this.lastPos.z);
    const trying = Math.hypot(cmd.move.forward, cmd.move.right) > 0.3 && !cmd.move.crouch;
    this.stuck = trying && moved < 1.2 * dt ? this.stuck + dt : Math.max(0, this.stuck - dt * 2);
    this.lastPos = { ...me.pos };
    if (this.stuck > 0.6 && this.jumpCool <= 0 && me.grounded) {
      cmd.move.jump = true;
      this.jumpCool = 1;
    }
    if (this.stuck > 1.5) {
      this.route = [];
      this.repath = 0;
      this.routeGoal = null;
      this.stuck = 0;
    }
    return cmd;
  }

  /** Cerca nemici visibili; sceglie il più vicino (o chi ci sta sparando). */
  private look(s: BotSenses): void {
    const me = s.self;
    let best: { id: number; d: number; pos: Vec3 } | null = null;
    const seen = new Set<number>();
    for (const o of s.others) {
      const dx = o.pos.x - me.pos.x, dz = o.pos.z - me.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > this.skill.viewRange) continue;
      const known = o.id === this.targetId || s.hurtBy?.id === o.id;
      const yawTo = Math.atan2(-dx, -dz);
      // si nota chi è nel campo visivo, chi è vicinissimo o chi ci ha appena sparato
      const inFov = Math.abs(angDiff(yawTo, this.yaw)) < this.skill.fov * DEG;
      if (!inFov && d > 8 && !known) continue;
      const head = { x: o.pos.x, y: o.pos.y + 1.55 - o.crouch * 0.55, z: o.pos.z };
      const chest = { x: o.pos.x, y: o.pos.y + 1.15 - o.crouch * 0.45, z: o.pos.z };
      if (!s.lineOfSight(me.eye, head) && !s.lineOfSight(me.eye, chest)) continue;
      // notare qualcuno richiede tempo: di più se è lontano, accovacciato o fermo
      seen.add(o.id);
      if (!known) {
        const moving = Math.hypot(o.vel.x, o.vel.z) > 1.5 ? 1.4 : 1;
        const gain = (0.05 * this.skill.spotSpeed * moving * (o.crouch ? 0.6 : 1)) / (0.35 + d / 22);
        const v = (this.spot.get(o.id) ?? 0) + gain;
        this.spot.set(o.id, v);
        if (v < 1) continue;
      }
      // chi ci colpisce ha la precedenza
      const score = d - (known ? 15 : 0);
      if (!best || score < best.d) best = { id: o.id, d: score, pos: o.pos };
    }
    for (const id of [...this.spot.keys()]) if (!seen.has(id)) this.spot.set(id, Math.max(0, this.spot.get(id)! - 0.05));
    if (best) {
      if (best.id !== this.targetId) {
        // nuovo bersaglio: reazione e mira da "riprendere"
        this.targetId = best.id;
        this.reactionLeft = this.skill.reaction * (0.8 + this.rng.next() * 0.5);
        const e = this.skill.aimError * DEG;
        this.errYaw = (this.rng.next() * 2 - 1) * e;
        this.errPitch = (this.rng.next() * 2 - 1) * e * 0.6;
        this.aimHead = this.rng.next() < this.skill.headshot;
        this.burst = 0;
        this.pause = 0;
      }
      this.mode = 'combat';
      this.lastSeen = { ...best.pos };
      this.lostFor = 0;
    } else if (this.mode === 'combat') {
      // perso di vista: si va a cercare dove era
      this.mode = this.lastSeen ? 'search' : 'roam';
      this.targetId = null;
    }
  }

  private dropTarget(): void {
    this.targetId = null;
    this.mode = 'roam';
    this.lastSeen = null;
  }

  private aimPoint(o: { pos: Vec3; vel: Vec3; crouch: number }): Vec3 {
    const y = this.aimHead ? 1.62 - o.crouch * 0.58 : 1.2 - o.crouch * 0.45;
    // mira dove il bersaglio era un attimo fa (nessun anticipo): muoversi fa sbagliare
    const lag = this.skill.trackLag;
    return { x: o.pos.x - o.vel.x * lag, y: o.pos.y + y, z: o.pos.z - o.vel.z * lag };
  }

  /** Raffiche per le armi automatiche, colpi ritmati per le altre. */
  private triggerPattern(s: BotSenses, dist: number, dt: number): boolean {
    if (s.weapon.auto) {
      if (this.pause > 0) {
        this.pause -= dt;
        return false;
      }
      if (this.burst <= 0) this.burst = dist < 15 ? 0.3 + this.rng.next() * 0.35 : dist < 40 ? 0.14 + this.rng.next() * 0.18 : 0.08 + this.rng.next() * 0.1;
      this.burst -= dt;
      if (this.burst <= 0) this.pause = dist < 15 ? 0.25 + this.rng.next() * 0.25 : 0.45 + this.rng.next() * 0.45;
      return true;
    }
    // semiautomatiche / otturatore: premere e rilasciare
    if (this.semiHeld) {
      this.semiHeld = false;
      this.pause = 60 / s.weapon.rpm + 0.15 + this.rng.next() * (s.weapon.scope ? 0.9 : 0.4);
      return false;
    }
    if (this.pause > 0) {
      this.pause -= dt;
      return false;
    }
    this.semiHeld = true;
    return true;
  }

  /** Gira per la zona sicura: sceglie una meta dentro il prossimo cerchio e ci va. */
  private roam(s: BotSenses, dt: number): { x: number; z: number } | null {
    const me = s.self;
    const z = s.zone;
    const g = this.guard;
    const prey = this.hunter ? s.others[0] : undefined;
    if (prey && Math.hypot(prey.pos.x - me.pos.x, prey.pos.z - me.pos.z) > 6) {
      // a caccia: sa più o meno da che parte si combatte
      this.hold = 0;
      return this.follow(s, prey.pos, dt);
    }
    const goalOk = g ? this.routeGoal && !this.strayed(this.routeGoal) : this.routeGoal && Math.hypot(this.routeGoal.x - z.next.x, this.routeGoal.z - z.next.z) < z.next.r * 0.85;
    const reached = this.routeGoal && Math.hypot(this.routeGoal.x - me.pos.x, this.routeGoal.z - me.pos.z) < 2.5;
    if (reached && goalOk && this.hold <= 0 && !this.held) {
      // arrivato: tiene la posizione e osserva prima di spostarsi di nuovo
      this.hold = this.eager ? this.rng.next() * 1.2 : 5 + this.rng.next() * 10;
      this.held = true;
      return null;
    }
    if (!this.routeGoal || !goalOk || (reached && this.hold <= 0)) {
      this.held = false;
      this.routeGoal = this.pickGoal(s);
      this.route = [];
      this.repath = 0;
    }
    if (!this.routeGoal) return null;
    return this.follow(s, this.routeGoal, dt);
  }

  private pickGoal(s: BotSenses): NavPoint | null {
    const z = s.zone;
    const me = s.self.pos;
    const inNext = Math.hypot(me.x - z.next.x, me.z - z.next.z) < z.next.r * 0.85;
    // in squadra: se il compagno più vicino è lontano, si va verso di lui
    const mate = (s.mates ?? []).slice().sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
    if (this.guard) {
      for (let i = 0; i < 12; i++) {
        const a = this.rng.next() * Math.PI * 2, r = Math.sqrt(this.rng.next()) * this.guard.r * 0.8;
        const cell = s.nav.nearestWalkable(this.guard.x + Math.cos(a) * r, this.guard.z + Math.sin(a) * r, 3);
        if (cell >= 0 && !this.strayed(s.nav.point(cell))) return s.nav.point(cell);
      }
      return null;
    }
    if (this.lure && this.rng.next() < 0.6) {
      const a = this.rng.next() * Math.PI * 2, r = Math.sqrt(this.rng.next()) * this.lure.r;
      const cell = s.nav.nearestWalkable(this.lure.x + Math.cos(a) * r, this.lure.z + Math.sin(a) * r, 3);
      if (cell >= 0) return s.nav.point(cell);
    }
    for (let i = 0; i < 25; i++) {
      let x: number, zz: number;
      if (inNext && mate && Math.hypot(mate.x - me.x, mate.z - me.z) > 14) {
        const a = this.rng.next() * Math.PI * 2;
        x = mate.x + Math.cos(a) * (4 + this.rng.next() * 6);
        zz = mate.z + Math.sin(a) * (4 + this.rng.next() * 6);
      } else if (inNext) {
        // già al sicuro: si perlustra la zona attorno (20-35 m), senza correre tutti al centro
        const a = this.rng.next() * Math.PI * 2;
        const r = 12 + this.rng.next() * 23;
        x = me.x + Math.cos(a) * r;
        zz = me.z + Math.sin(a) * r;
        if (Math.hypot(x - z.next.x, zz - z.next.z) > z.next.r * 0.85) continue;
      } else {
        // fuori dal prossimo cerchio: ci si sposta dentro, dalla parte più vicina
        const dx = me.x - z.next.x, dz = me.z - z.next.z;
        const d = Math.hypot(dx, dz) || 1;
        const depth = z.next.r * (0.35 + this.rng.next() * 0.4);
        const side = (this.rng.next() - 0.5) * z.next.r * 0.6;
        x = z.next.x + (dx / d) * depth - (dz / d) * side;
        zz = z.next.z + (dz / d) * depth + (dx / d) * side;
      }
      const cell = s.nav.nearestWalkable(x, zz, 4);
      if (cell >= 0) return s.nav.point(cell);
    }
    const any = s.nav.walkable[Math.floor(this.rng.next() * s.nav.walkable.length)];
    return any !== undefined ? s.nav.point(any) : null;
  }

  /** Direzione verso il prossimo punto del percorso per arrivare a `goal`. */
  private follow(s: BotSenses, goal: Vec3, dt: number): { x: number; z: number } | null {
    const me = s.self;
    this.repath -= dt;
    const goalMoved = !this.route.length || Math.hypot(this.route[this.route.length - 1]!.x - goal.x, this.route[this.route.length - 1]!.z - goal.z) > 4;
    if ((goalMoved && this.repath <= 0) || (!this.route.length && this.repath <= 0)) {
      const cell = s.nav.nearestWalkable(goal.x, goal.z, 4);
      this.route = cell >= 0 ? s.nav.route(me.pos, cell, s.clear) ?? [] : [];
      this.repath = 1 + this.rng.next();
    }
    while (this.route.length && Math.hypot(this.route[0]!.x - me.pos.x, this.route[0]!.z - me.pos.z) < 1.3) this.route.shift();
    const next = this.route[0] ?? (this.route.length === 0 ? goal : null);
    if (!next) return null;
    const dx = next.x - me.pos.x, dz = next.z - me.pos.z;
    const d = Math.hypot(dx, dz);
    return d < 0.5 ? null : { x: dx / d, z: dz / d };
  }
}

/** Angoli (convenzione della visuale: yaw 0 = -Z) per guardare da `a` verso `b`. */
export function anglesTo(a: Vec3, b: Vec3): { yaw: number; pitch: number } {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

/** Differenza tra angoli in (-π, π]. */
export function angDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
