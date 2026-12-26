/**
 * Una partita battle royale: soldati (il giocatore e i bot), armi, proiettili, zona,
 * eliminazioni e classifica. Tutti contro tutti, l'ultimo in piedi vince.
 *
 * È logica pura a passo fisso: oggi gira nel browser, nella tappa 8 girerà sul server
 * (autoritativo) con gli stessi risultati. Il mondo fisico arriva da fuori (`MatchWorld`).
 *
 * Il giocatore umano è "esterno": il client simula il suo movimento e le sue armi e qui ne
 * copia la posizione a ogni passo (`syncExternal`); i suoi colpi arrivano con `damage`.
 */
import { getWeapon, type WeaponDef } from '../config/weapons.js';
import type { MovementParams } from '../config/movement.js';
import { Rng } from '../maps/borgo/rng.js';
import type { Vec3 } from '../math.js';
import { createMoveState, eyeHeight, stepMovement, type CharacterMotor, type MoveInput, type MoveState } from '../movement.js';
import { fireBullet, stepBullet, type Bullet, type BulletTarget, type WorldHit } from '../weapons/ballistics.js';
import type { HitZone } from '../weapons/hitbox.js';
import { createWeaponState, damageAt, tickWeapon, type WeaponState } from '../weapons/weaponState.js';
import { zoneMultiplier } from '../weapons/hitbox.js';
import { GRENADE, GRENADE_NAME, blastDamage, stepGrenade, type Grenade } from '../weapons/grenade.js';
import { BotBrain, SKILLS, type Brain, type Difficulty, type Guard } from './bot.js';
import type { NavGrid } from './navgrid.js';
import { ZONE_PHASES, Zone, type Circle } from './zone.js';

export interface MatchWorld {
  raycast(o: Vec3, d: Vec3, maxT: number): WorldHit | null;
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean;
  nav: NavGrid;
  /** un "corpo" per le collisioni di un nuovo soldato */
  makeMotor(): CharacterMotor & { dispose?(): void };
  movement: MovementParams;
}

export interface SoldierInit {
  id: number;
  name: string;
  faction: string;
  /** null = giocatore umano */
  bot: Difficulty | null;
  /** giocatore umano collegato in rete: il server lo muove con i suoi comandi */
  remote?: boolean;
  /** squadra (chi è nella stessa squadra non si colpisce); se manca, ognuno fa squadra da solo */
  team?: number;
  loadout: string[];
  pos: Vec3;
  yaw: number;
  /** bot: posto da sorvegliare, da cui non si allontana */
  guard?: Guard;
  /** cervello diverso da quello dei bot (mitraglieri, compagni di squadra) */
  brain?: Brain;
  /** campagna: ai colpi mortali cade a terra ferito invece di morire */
  sturdy?: boolean;
  /** moltiplicatore del danno subito e inflitto (compagni di squadra) */
  armor?: number;
  punch?: number;
  /** moltiplicatore della velocità */
  speed?: number;
}

export interface Soldier {
  /** arena: portato da un soffio, fino all'atterraggio non corregge la traiettoria */
  riding?: boolean;
  id: number;
  name: string;
  faction: string;
  bot: Brain | null;
  /** campagna: ai colpi mortali cade ferito (`down`) e qualcuno può rialzarlo */
  sturdy: boolean;
  down: boolean;
  /** secondi passati a terra */
  downFor: number;
  armor: number;
  punch: number;
  move: MoveState;
  motor: (CharacterMotor & { dispose?(): void }) | null;
  yaw: number;
  pitch: number;
  weapons: WeaponState[];
  active: number;
  /** 0..1, quanto sta mirando */
  ads: number;
  health: number;
  alive: boolean;
  kills: number;
  /** posizione in classifica (1 = vincitore), 0 finché è in gioco */
  place: number;
  /** squadra */
  team: number;
  /** ultimo che lo ha colpito e quando (secondi di partita) */
  lastHit: { by: number; at: number; from: Vec3 } | null;
  /** spari sentiti in questo passo (posizioni dei tiratori) */
  heard: Vec3[];
  /** per l'animazione: ha sparato / ricarica / è in aria */
  firedAt: number;
  /** ultimo comando applicato (giocatori in rete) */
  lastSeq: number;
  /** granate in tasca */
  grenades: number;
  /** quando potrà lanciare la prossima (secondi di partita) */
  nextThrow: number;
  /** caricatore che non finisce mai (modalità nascosta): niente ricarica */
  bottomless: boolean;
  /** arena: appena rinato, i colpi non fanno danno */
  guarded: boolean;
  /** arena: più o meno svelto degli altri */
  speed: number;
}

/** Comandi di un soldato per un passo: quelli di un bot o quelli che arrivano dalla rete. */
export interface SoldierCommand {
  move: MoveInput;
  yaw: number;
  pitch: number;
  trigger: boolean;
  ads: boolean;
  reload: boolean;
  /** bot: passa all'altra arma */
  switchWeapon?: boolean;
  /** giocatore: arma in mano (indice dello slot) */
  slot?: number;
}

export type MatchEvent =
  | { type: 'shot'; shooter: number; def: WeaponDef; origin: Vec3; bullets: Bullet[] }
  | { type: 'impact'; point: Vec3; normal: Vec3; surface: string; bullet: Bullet }
  | { type: 'hit'; victim: number; attacker: number; damage: number; zone: HitZone | 'zona'; point: Vec3; killed: boolean; from: Vec3 }
  | { type: 'kill'; victim: number; attacker: number; weapon: string; head: boolean; place: number }
  | { type: 'reload'; soldier: number; def: WeaponDef }
  | { type: 'down'; soldier: number }
  | { type: 'revive'; soldier: number }
  | { type: 'end'; winner: number; team: number }
  /** granata lanciata (posizione e velocità di partenza: chi guarda la fa volare da sé) */
  | { type: 'grenade'; id: number; owner: number; pos: Vec3; vel: Vec3 }
  /** granata esplosa */
  | { type: 'blast'; id: number; owner: number; pos: Vec3 };

const ZONE_ATTACKER = -1;

/**
 * 'br': zona che si stringe, vince l'ultima squadra in piedi.
 * 'campaign': niente zona né vincitore (decide la regia della missione) e chi gioca recupera la vita.
 * 'arena': niente zona né vincitore, tutti recuperano la vita e si rinasce (arena/arena.ts).
 */
export type MatchRules = 'br' | 'campaign' | 'arena';

/** Recupero della vita nella campagna: secondi senza colpi, poi punti al secondo. */
const REGEN_DELAY = 4.5;
const REGEN_RATE = 22;

export class Match {
  readonly soldiers: Soldier[] = [];
  readonly zone: Zone;
  readonly bullets: Bullet[] = [];
  /** granate in volo o a terra, in attesa di esplodere */
  readonly grenades: Grenade[] = [];
  private nextGrenade = 1;
  /** eventi del passo (il client li legge e li svuota) */
  readonly events: MatchEvent[] = [];
  time = 0;
  winner: number | null = null;
  /** squadra vincitrice */
  winnerTeam: number | null = null;
  /**
   * Giocatori in rete: i loro proiettili qui servono solo per gli impatti; il danno arriva dai
   * colpi segnalati (claimHit), perché ognuno vede gli altri con un piccolo ritardo.
   */
  hitsByClaim = false;
  /** pallini sparati e non ancora "spesi" in colpi segnalati, per giocatore */
  private readonly hitCredit = new Map<number, number>();
  private readonly rng: Rng;

  constructor(
    private readonly world: MatchWorld,
    inits: SoldierInit[],
    zoneStart: Circle,
    private readonly seed: number,
    zoneValid?: (x: number, z: number) => boolean,
    readonly rules: MatchRules = 'br',
    /** durata della partita: 1 = normale, 1,6 = ogni fase della zona dura il 60% in più */
    zonePace = 1,
  ) {
    this.rng = new Rng(seed);
    const phases = ZONE_PHASES.map((p) => ({ ...p, wait: p.wait * zonePace, shrink: p.shrink * zonePace }));
    this.zone = new Zone(zoneStart, seed ^ 0x5bd1e995, phases, zoneValid);
    for (const it of inits) this.addSoldier(it);
  }

  /** Mette in campo un soldato (anche a partita iniziata: i rinforzi della campagna). */
  addSoldier(it: SoldierInit): Soldier {
    const brain = it.brain ?? (it.bot ? new BotBrain(SKILLS[it.bot], new Rng(this.seed + it.id * 7919), it.id) : null);
    if (brain) brain.yaw = it.yaw;
    if (this.rules === 'campaign' && brain instanceof BotBrain) brain.enlist(it.guard ?? null);
    const s: Soldier = {
      id: it.id,
      name: it.name,
      faction: it.faction,
      bot: brain,
      move: createMoveState(it.pos),
      sturdy: it.sturdy ?? false,
      down: false,
      downFor: 0,
      armor: it.armor ?? 1,
      punch: it.punch ?? 1,
      motor: brain || it.remote ? this.world.makeMotor() : null,
      yaw: it.yaw,
      pitch: 0,
      weapons: it.loadout.map((w) => createWeaponState(getWeapon(w))),
      active: 0,
      ads: 0,
      health: 100,
      alive: true,
      kills: 0,
      place: 0,
      team: it.team ?? it.id,
      lastHit: null,
      heard: [],
      firedAt: -1,
      lastSeq: -1,
      grenades: GRENADE.start,
      nextThrow: 0,
      bottomless: false,
      guarded: false,
      speed: it.speed ?? 1,
    };
    this.soldiers.push(s);
    return s;
  }

  get alive(): Soldier[] {
    return this.soldiers.filter((s) => s.alive);
  }

  get(id: number): Soldier | undefined {
    return this.soldiers.find((s) => s.id === id);
  }

  /** Copia lo stato del giocatore umano (simulato dal client). */
  syncExternal(id: number, move: MoveState, yaw: number, pitch: number): void {
    const s = this.get(id);
    if (!s || !s.alive) return;
    s.move = move;
    s.yaw = yaw;
    s.pitch = pitch;
  }

  /** Bersagli per i proiettili (soldati vivi). */
  bulletTargets(exceptTeam?: number): BulletTarget[] {
    return this.alive
      .filter((s) => !s.down && (exceptTeam === undefined || s.team !== exceptTeam))
      .map((s) => ({ id: s.id, pose: { pos: s.move.pos, yaw: s.yaw, crouch: s.move.crouching ? 1 : 0 } }));
  }

  /** Squadre con almeno un soldato in piedi. */
  aliveTeams(): Set<number> {
    return new Set(this.alive.map((s) => s.team));
  }

  eye(s: Soldier): Vec3 {
    return { x: s.move.pos.x, y: s.move.pos.y + eyeHeight(s.move, this.world.movement), z: s.move.pos.z };
  }

  /** Danno a un soldato. Ritorna se è stato eliminato. */
  damage(victimId: number, amount: number, attackerId: number, zone: HitZone | 'zona', point: Vec3, weapon = ''): { killed: boolean } | null {
    const v = this.get(victimId);
    if (!v || !v.alive || v.down || this.winner !== null) return null;
    if (v.guarded && attackerId !== victimId && zone !== 'zona') return null;
    const a = this.get(attackerId);
    amount *= v.armor * (a?.punch ?? 1);
    // niente fuoco amico
    if (a && a !== v && a.team === v.team) return null;
    v.health -= amount;
    if (v.health <= 0 && v.sturdy && zone !== 'zona') {
      // ferito: resta a terra finché qualcuno lo rialza
      v.health = 1;
      v.down = true;
      v.downFor = 0;
      this.events.push({ type: 'hit', victim: victimId, attacker: attackerId, damage: amount, zone, point, killed: false, from: a ? { ...a.move.pos } : { ...point } }, { type: 'down', soldier: victimId });
      return { killed: false };
    }
    const from = a ? { ...a.move.pos } : { ...point };
    if (a) v.lastHit = { by: attackerId, at: this.time, from };
    const killed = v.health <= 0;
    this.events.push({ type: 'hit', victim: victimId, attacker: attackerId, damage: amount, zone, point, killed, from });
    if (killed) this.kill(v, attackerId, weapon, zone === 'head');
    return { killed };
  }

  /** Rialza un ferito. */
  revive(id: number, health = 100): void {
    const s = this.get(id);
    if (!s?.alive || !s.down) return;
    s.down = false;
    s.health = health;
    s.lastHit = null;
    this.events.push({ type: 'revive', soldier: id });
  }

  /** Arena: torna in gioco chi è caduto, con vita e munizioni piene. */
  respawn(id: number, pos: Vec3, yaw: number): void {
    const s = this.get(id);
    if (!s || s.alive) return;
    s.move = createMoveState(pos);
    s.yaw = yaw;
    s.pitch = 0;
    s.weapons = s.weapons.map((w) => createWeaponState(w.def));
    s.active = s.ads = 0;
    s.health = 100;
    s.alive = true;
    s.lastHit = null;
    s.riding = false;
    s.heard = [];
    s.grenades = GRENADE.start;
    if (s.bot) {
      s.motor = this.world.makeMotor();
      s.bot.yaw = yaw;
      if (s.bot instanceof BotBrain) s.bot.wake();
    }
  }

  /** Un ferito che nessuno ha raggiunto in tempo. */
  bleedOut(id: number): void {
    const s = this.get(id);
    if (s?.alive && s.down) this.kill(s, s.lastHit?.by ?? ZONE_ATTACKER, '', false);
  }

  private kill(v: Soldier, attackerId: number, weapon: string, head: boolean): void {
    v.health = 0;
    v.alive = false;
    // la posizione in classifica è della squadra: si decide quando cade l'ultimo dei suoi
    const teams = this.aliveTeams();
    if (!teams.has(v.team)) {
      const place = teams.size + 1;
      for (const m of this.soldiers) if (m.team === v.team) m.place = place;
    }
    v.motor?.dispose?.();
    v.motor = null;
    // chi muore per la zona o cadendo: il merito va all'ultimo che l'ha colpito (se recente)
    let killer = attackerId;
    if (killer === ZONE_ATTACKER && v.lastHit && this.time - v.lastHit.at < 10) killer = v.lastHit.by;
    const k = this.get(killer);
    if (k && k !== v) k.kills++;
    this.events.push({ type: 'kill', victim: v.id, attacker: killer, weapon, head, place: v.place });
    const left = this.alive;
    if (this.rules === 'br' && this.winner === null && left.length > 0 && this.aliveTeams().size === 1) {
      this.winner = left[0]!.id;
      this.winnerTeam = left[0]!.team;
      for (const m of this.soldiers) if (m.team === this.winnerTeam) m.place = 1;
      this.events.push({ type: 'end', winner: this.winner, team: this.winnerTeam });
    }
  }

  /** sotto questa quota si è caduti dalla mappa */
  abyss = -30;
  /** luoghi in cui i bot non devono mettere piede (bordo dell'isola, lava) */
  unsafe: ((x: number, y: number, z: number) => boolean) | null = null;

  step(dt: number): void {
    if (this.winner !== null) {
      this.stepBullets(dt);
      return;
    }
    this.time += dt;
    if (this.rules === 'br') this.zone.step(dt);
    else this.recover(dt);

    for (const s of this.soldiers) {
      if (s.down) {
        s.downFor += dt;
        // a terra non si muove: cade solo se è in aria
        if (s.motor) stepMovement(s.move, { forward: 0, right: 0, yaw: s.yaw, jump: false, crouch: true, aim: false }, dt, this.world.movement, s.motor);
        continue;
      }
      if (!s.alive || !s.bot || !s.motor) continue;
      this.stepBot(s, dt);
    }
    this.stepBullets(dt);
    this.stepGrenades(dt);

    // zona e cadute nel vuoto
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      if (s.move.pos.y < this.abyss) {
        this.damage(s.id, 999, ZONE_ATTACKER, 'zona', s.move.pos);
        continue;
      }
      if (this.rules === 'br' && this.zone.outside(s.move.pos.x, s.move.pos.z) > 0) this.damage(s.id, this.zone.dps * dt, ZONE_ATTACKER, 'zona', s.move.pos, 'zona');
    }
    for (const s of this.soldiers) if (s.lastHit && this.time - s.lastHit.at > 2.5 && s.bot) s.lastHit = null;
  }

  /** Campagna: dopo qualche secondo al riparo chi gioca torna in forze. */
  private recover(dt: number): void {
    for (const s of this.soldiers) {
      if ((s.bot && !s.sturdy && this.rules !== 'arena') || !s.alive || s.down || s.health >= 100) continue;
      if (!s.lastHit || this.time - s.lastHit.at > REGEN_DELAY) s.health = Math.min(100, s.health + REGEN_RATE * dt);
    }
  }

  /**
   * Un bot non cammina dentro un pericolo: se il prossimo passo ci finisce, prova a scartare di lato
   * (60 e 110 gradi, dai due lati), altrimenti si ferma. Il percorso resta quello di prima.
   */
  private keepSafe(s: Soldier, move: SoldierCommand['move']): void {
    if (s.riding) {
      if (s.move.grounded && s.move.vel.y <= 0) s.riding = false;
      else move.forward = move.right = 0;
    }
    const p = s.move.pos;
    // se nel pericolo c'è già, deve poterne uscire
    if (!this.unsafe || (move.forward === 0 && move.right === 0) || this.unsafe(p.x, p.y, p.z)) return;
    const sn = Math.sin(move.yaw), cs = Math.cos(move.yaw), { forward: f, right: r } = move, len = Math.hypot(f, r);
    for (const turn of [0, 1.05, -1.05, 1.92, -1.92]) {
      const c = Math.cos(turn), q = Math.sin(turn), nf = f * c - r * q, nr = f * q + r * c;
      const dx = (-sn * nf + cs * nr) / len, dz = (-cs * nf - sn * nr) / len;
      if (this.unsafe(p.x + dx * 0.8, p.y, p.z + dz * 0.8) || this.unsafe(p.x + dx * 1.7, p.y, p.z + dz * 1.7)) continue;
      move.forward = nf;
      move.right = nr;
      return;
    }
    move.forward = move.right = 0;
  }

  private stepBot(s: Soldier, dt: number): void {
    const brain = s.bot!;
    const w = s.weapons[s.active]!;
    // i compagni di squadra non sono bersagli: il bot cerca di restare vicino a loro
    const others = this.soldiers
      .filter((o) => o.alive && !o.down && o.id !== s.id && o.team !== s.team)
      .map((o) => ({ id: o.id, pos: o.move.pos, vel: o.move.vel, crouch: o.move.crouching ? 1 : 0 }));
    const mates = this.soldiers.filter((o) => o.alive && o.id !== s.id && o.team === s.team).map((o) => o.move.pos);
    const eye = this.eye(s);
    const cmd = brain.think(
      {
        self: { id: s.id, pos: s.move.pos, vel: s.move.vel, eye, yaw: s.yaw, pitch: s.pitch, grounded: s.move.grounded, health: s.health },
        others,
        lineOfSight: (a, b) => this.lineOfSight(a, b),
        zone: this.zone,
        nav: this.world.nav,
        clear: this.world.clear,
        weapon: {
          ammo: w.ammo,
          magazine: w.def.magazine,
          reserve: w.reserve,
          reloading: w.reloading > 0,
          range: w.def.range.zero,
          auto: w.def.mode === 'auto',
          rpm: w.def.rpm,
          recoilPitch: w.recoilPitch,
          recoilYaw: w.recoilYaw,
          scope: w.def.ads.scope,
        },
        hurtBy: s.lastHit ? { id: s.lastHit.by, from: s.lastHit.from } : null,
        heard: s.heard,
        mates,
      },
      dt,
    );
    s.heard = [];
    this.keepSafe(s, cmd.move);
    this.runCommand(s, cmd, dt);
  }

  /**
   * Un passo di un giocatore umano collegato in rete (il server lo chiama per ogni comando
   * ricevuto, nell'ordine). Ritorna false se il soldato non può più agire.
   */
  applyCommand(id: number, seq: number, cmd: SoldierCommand, dt: number): boolean {
    const s = this.get(id);
    if (!s || !s.alive || !s.motor || this.winner !== null) return false;
    if (seq <= s.lastSeq) return true; // già applicato
    s.lastSeq = seq;
    this.runCommand(s, cmd, dt);
    return true;
  }

  /** Movimento e arma di un soldato simulato qui (bot o giocatore in rete). */
  private runCommand(s: Soldier, cmd: SoldierCommand, dt: number): void {
    s.yaw = cmd.yaw;
    s.pitch = cmd.pitch;
    const switchTo = (next: number) => {
      if (next === s.active || !s.weapons[next]) return;
      if (s.bot && s.weapons[next]!.ammo + s.weapons[next]!.reserve <= 0) return;
      s.active = next;
      s.weapons[next]!.drawing = s.weapons[next]!.def.drawTime;
      s.weapons[next]!.reloading = 0;
    };
    if (cmd.switchWeapon && s.weapons.length > 1) switchTo((s.active + 1) % s.weapons.length);
    if (cmd.slot !== undefined) switchTo(cmd.slot);
    const wd = s.weapons[s.active]!;
    s.ads = Math.max(0, Math.min(1, s.ads + (cmd.ads ? 1 : -1) * (dt / wd.def.ads.time)));
    stepMovement(s.move, { ...cmd.move, speedMul: (cmd.move.speedMul ?? 1) * wd.def.moveMul * s.speed }, dt, this.world.movement, s.motor!);

    // caricatore che non finisce: sempre pieno, e nessuna ricarica in corso
    if (s.bottomless) {
      wd.ammo = wd.def.magazine;
      wd.reserve = wd.def.reserve;
      wd.reloading = 0;
    }
    const ev = tickWeapon(
      wd,
      { trigger: cmd.trigger, reload: cmd.reload && !s.bottomless, ads: s.ads, moveFrac: Math.hypot(s.move.vel.x, s.move.vel.z) / this.world.movement.runSpeed, grounded: s.move.grounded, yaw: cmd.yaw, pitch: cmd.pitch },
      dt,
      this.rng,
    );
    if (ev.reloadStarted) this.events.push({ type: 'reload', soldier: s.id, def: wd.def });
    for (const shot of ev.shots) this.fire(s, wd.def, this.eye(s), shot.dirs, shot.tracer);
  }

  /** Registra uno sparo (anche del giocatore, per far sentire il rumore ai bot). */
  fire(s: Soldier, def: WeaponDef, origin: Vec3, dirs: Vec3[], tracer: boolean): void {
    const bullets = dirs.map((d) => fireBullet(def, s.id, origin, d, tracer));
    if (this.hitsByClaim && !s.bot) this.hitCredit.set(s.id, Math.min(40, (this.hitCredit.get(s.id) ?? 0) + dirs.length));
    // i proiettili si simulano qui solo per i soldati mossi da questa partita (bot e giocatori in rete)
    if (s.motor) this.bullets.push(...bullets);
    s.firedAt = this.time;
    this.events.push({ type: 'shot', shooter: s.id, def, origin, bullets });
    // chi è abbastanza vicino sente lo sparo
    for (const o of this.soldiers) {
      if (!o.alive || o === s || !o.bot) continue;
      const d = Math.hypot(o.move.pos.x - origin.x, o.move.pos.z - origin.z);
      if (d < (def.sound.kind === 'sniper' ? 120 : 70)) o.heard.push({ ...s.move.pos });
    }
  }

  private stepBullets(dt: number): void {
    // i proiettili attraversano i compagni di squadra di chi ha sparato
    const byTeam = new Map<number, BulletTarget[]>();
    const targetsFor = (team: number) => {
      let t = byTeam.get(team);
      if (!t) byTeam.set(team, (t = this.bulletTargets(team)));
      return t;
    };
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]!;
      const owner = this.get(b.owner);
      const team = owner?.team ?? -999;
      const claimed = this.hitsByClaim && owner && !owner.bot;
      const res = stepBullet(b, dt, (o, d, maxT) => this.world.raycast(o, d, maxT), claimed ? [] : targetsFor(team));
      if (!res) continue;
      this.bullets.splice(i, 1);
      if (res.kind === 'world') this.events.push({ type: 'impact', point: res.hit.point, normal: res.hit.normal, surface: res.hit.surface, bullet: b });
      else if (res.kind === 'target') {
        // i bot dei livelli facili fanno meno danno ai giocatori umani
        const shooter = this.get(b.owner);
        const victim = this.get(res.targetId);
        const mul = shooter?.bot && victim && !victim.bot ? shooter.bot.skill.damageMul : 1;
        this.damage(res.targetId, res.damage * mul, b.owner, res.zone, res.point, b.def.name);
      }
    }
  }

  /**
   * Colpo segnalato da un giocatore in rete. Si applica solo se è plausibile: chi spara e il
   * bersaglio sono vivi e nemici, c'è un proiettile sparato da "spendere", la distanza è quella
   * dichiarata (con margine) ed entro la gittata, e il bersaglio è a vista.
   */
  claimHit(shooterId: number, targetId: number, zone: HitZone, dist: number): boolean {
    const s = this.get(shooterId), t = this.get(targetId);
    if (!s || !t || !s.alive || !t.alive || s.team === t.team || this.winner !== null) return false;
    const credit = this.hitCredit.get(shooterId) ?? 0;
    if (credit <= 0) return false;
    const def = s.weapons[s.active]!.def;
    const real = Math.hypot(t.move.pos.x - s.move.pos.x, t.move.pos.z - s.move.pos.z);
    if (!Number.isFinite(dist) || dist > def.range.zero * 2.2 + 20 || Math.abs(real - dist) > 4 + real * 0.15) return false;
    const eye = this.eye(s);
    const tp = t.move.pos;
    const visible = [0.5, 1.2, 1.6].some((h) => this.lineOfSight(eye, { x: tp.x, y: tp.y + h, z: tp.z }));
    if (!visible) return false;
    this.hitCredit.set(shooterId, credit - 1);
    const z: HitZone = zone === 'head' || zone === 'torso' || zone === 'pelvis' || zone === 'legs' ? zone : 'torso';
    const dmg = damageAt(def, dist) * zoneMultiplier(z, def.headMul, def.limbMul);
    this.damage(targetId, dmg, shooterId, z, { x: tp.x, y: tp.y + 1.2, z: tp.z }, def.name);
    return true;
  }

  /**
   * Lancia una granata. `from` e `vel` arrivano da chi lancia (il browser del giocatore):
   * si accettano solo se plausibili, cioè partenza vicina agli occhi del soldato e velocità
   * non più forte di un lancio vero. Ritorna false se non si può lanciare.
   */
  throwGrenade(id: number, from: Vec3, vel: Vec3): boolean {
    const s = this.get(id);
    if (!s || !s.alive || s.down || this.winner !== null || s.grenades <= 0 || this.time < s.nextThrow) return false;
    const nums = [from.x, from.y, from.z, vel.x, vel.y, vel.z];
    if (!nums.every(Number.isFinite)) return false;
    const eye = this.eye(s);
    if (Math.hypot(from.x - eye.x, from.y - eye.y, from.z - eye.z) > 3) return false;
    const speed = Math.hypot(vel.x, vel.y, vel.z);
    if (speed > GRENADE.speed + GRENADE.lift + 12) return false;
    // la partenza deve essere a vista dagli occhi (niente granate lanciate oltre un muro)
    if (!this.lineOfSight(eye, from)) return false;
    s.grenades--;
    s.nextThrow = this.time + GRENADE.cooldown;
    const g: Grenade = { id: this.nextGrenade++, owner: id, pos: { ...from }, vel: { ...vel }, fuse: GRENADE.fuse, rest: false };
    this.grenades.push(g);
    this.events.push({ type: 'grenade', id: g.id, owner: id, pos: { ...from }, vel: { ...vel } });
    return true;
  }

  private stepGrenades(dt: number): void {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i]!;
      stepGrenade(g, dt, (o, d, t) => this.world.raycast(o, d, t));
      if (g.fuse > 0) continue;
      this.grenades.splice(i, 1);
      this.explode(g);
    }
  }

  /** Esplosione: danno a chi è vicino e non è riparato da un muro; i bot la sentono. */
  private explode(g: Grenade): void {
    const at = { x: g.pos.x, y: g.pos.y + 0.25, z: g.pos.z };
    this.events.push({ type: 'blast', id: g.id, owner: g.owner, pos: { ...g.pos } });
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      const p = s.move.pos;
      const d = Math.hypot(p.x - at.x, p.z - at.z);
      if (s.bot && d < 60) s.heard.push({ ...at });
      // il corpo è alto: si misura la distanza dal punto del corpo più vicino
      const body = { x: p.x, y: Math.max(p.y + 0.3, Math.min(p.y + 1.5, at.y)), z: p.z };
      const dist = Math.hypot(body.x - at.x, body.y - at.y, body.z - at.z);
      const dmg = blastDamage(dist);
      if (dmg <= 0) continue;
      // riparato se né il petto né la testa si vedono dal punto dell'esplosione
      const seen = [0.4, 1.1, 1.6].some((h) => this.lineOfSight(at, { x: p.x, y: p.y + h, z: p.z }));
      if (!seen) continue;
      this.damage(s.id, dmg, g.owner, 'torso', { x: p.x, y: p.y + 1.1, z: p.z }, GRENADE_NAME);
    }
  }

  lineOfSight(a: Vec3, b: Vec3): boolean {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-3) return true;
    return this.world.raycast(a, { x: dx / len, y: dy / len, z: dz / len }, len) === null;
  }

  dispose(): void {
    for (const s of this.soldiers) s.motor?.dispose?.();
  }
}

/** Armi possibili per i bot (primarie), una a caso per ciascuno. */
export function randomLoadout(rng: Rng, difficulty: Difficulty): string[] {
  const primaries = [
    'assaultrifle_2', 'assaultrifle_1', 'assaultrifle_3', 'assaultrifle_5', 'assaultrifle2_1', 'assaultrifle2_2', 'assaultrifle2_4',
    'submachinegun_1', 'submachinegun_2', 'submachinegun_3', 'submachinegun_5', 'bullpup_1', 'bullpup_2',
    'shotgun_1', 'shotgun_4', 'assaultrifle_4', 'assaultrifle2_3',
    ...(difficulty === 'recluta' ? [] : ['sniperrifle_1', 'sniperrifle_6', 'sniperrifle_4']),
  ];
  const sidearms = ['pistol_1', 'pistol_2', 'pistol_3', 'revolver_5', 'revolver_1'];
  return [rng.pick(primaries), rng.pick(sidearms)];
}

/**
 * Punti di partenza sparsi: celle percorribili dentro `circle`, lontane almeno `minDist` tra loro
 * e, se possibile, nascoste l'una all'altra (`visible` = c'è linea di vista tra due punti):
 * così nessuno inizia la partita già sotto tiro.
 */
export function spreadSpawns(nav: NavGrid, n: number, rng: Rng, circle: Circle, minDist = 32, visible?: (a: Vec3, b: Vec3) => boolean): Vec3[] {
  const cells = nav.walkable.filter((i) => {
    const p = nav.point(i);
    return Math.hypot(p.x - circle.x, p.z - circle.z) < circle.r;
  });
  const eye = (p: Vec3) => ({ x: p.x, y: p.y + 1.6, z: p.z });
  const out: Vec3[] = [];
  // prima con tutte le condizioni, poi allentandole se non ci si riesce
  for (let pass = 0; out.length < n && pass < 12; pass++) {
    const d = minDist * Math.pow(0.85, Math.max(0, pass - 3));
    const hide = pass < 6 && visible;
    for (let tries = 0; tries < 500 && out.length < n; tries++) {
      const p = nav.point(cells[Math.floor(rng.next() * cells.length)]!);
      if (!out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= d)) continue;
      if (hide && out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 90 && visible(eye(p), eye(q)))) continue;
      out.push({ x: p.x, y: p.y + 0.1, z: p.z });
    }
  }
  return out;
}

/**
 * Partenze per squadre: un punto (lontano e nascosto dagli altri) per ogni squadra, e i
 * compagni attorno a 3-6 m. `teams[i]` = squadra del soldato i; ritorna una posizione per soldato.
 */
export function squadSpawns(nav: NavGrid, teams: number[], rng: Rng, circle: Circle, visible?: (a: Vec3, b: Vec3) => boolean): Vec3[] {
  const ids = [...new Set(teams)];
  // più squadre ci sono, meno spazio c'è tra una partenza e l'altra
  const bases = spreadSpawns(nav, ids.length, rng, circle, ids.length <= 6 ? 45 : ids.length <= 12 ? 32 : 24, visible);
  const count = new Map<number, number>();
  return teams.map((t) => {
    const base = bases[ids.indexOf(t)]!;
    const k = count.get(t) ?? 0;
    count.set(t, k + 1);
    if (k === 0) return base;
    const a = (k / 4) * Math.PI * 2 + rng.next() * 0.6;
    const r = 3 + rng.next() * 3;
    const cell = nav.nearestWalkable(base.x + Math.cos(a) * r, base.z + Math.sin(a) * r, 3);
    if (cell < 0) return { ...base, x: base.x + 1.2 * k, z: base.z };
    const p = nav.point(cell);
    return { x: p.x, y: p.y + 0.1, z: p.z };
  });
}
