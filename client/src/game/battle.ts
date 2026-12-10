/**
 * La modalità battle royale nel client: crea la partita (logica condivisa in @uf/shared),
 * la fa avanzare a passo fisso, e trasforma i suoi eventi in quello che si vede e si sente:
 * bot animati, colpi, traccianti, impatti, zona, registro delle uccisioni, danni subiti.
 */
import * as THREE from 'three';
import {
  Match,
  NavGrid,
  RapierMotor,
  Rng,
  randomLoadout,
  spreadSpawns,
  type Difficulty,
  type HitZone,
  type MapDef,
  type MovementParams,
  type MoveState,
  type PhysicsWorld,
  type Vec3,
  type WeaponDef,
  type BulletTarget,
} from '@uf/shared';
import type { Sfx } from '../audio/sfx';
import type { ShootTargets } from '../weapons/controller';
import type { Effects } from '../weapons/effects';
import { BotView } from './botView';
import { ZoneView } from './zoneView';

export const PLAYER_ID = 1;

const NAMES: Record<string, string[]> = {
  us: ['Miller', 'Carter', 'Walsh', 'Hayes', 'Brooks', 'Doyle', 'Turner', 'Price'],
  de: ['Bauer', 'Keller', 'Wolf', 'Brandt', 'Vogel', 'Lang', 'Krause', 'Hahn'],
  ru: ['Ivanov', 'Petrov', 'Sokolov', 'Volkov', 'Orlov', 'Morozov', 'Lebedev', 'Kozlov'],
};
const FACTIONS = ['us', 'de', 'ru'] as const;

export interface BattleCallbacks {
  /** il giocatore è stato colpito (danno, da dove) */
  playerHit(damage: number, from: Vec3, zone: boolean): void;
  /** riga del registro delle uccisioni (HTML già pronto) */
  feed(html: string): void;
  /** il giocatore ha eliminato qualcuno */
  playerKill(head: boolean, weapon: string): void;
  /** fine per il giocatore: eliminato (killer) o vincitore */
  playerOut(result: { place: number; total: number; kills: number; killer: string | null; weapon: string; won: boolean; time: number }): void;
  zoneShrinking(): void;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class Battle implements ShootTargets {
  match: Match | null = null;
  private nav: NavGrid | null = null;
  private readonly view: BotView;
  private readonly zone: ZoneView;
  /** tracciante di ogni proiettile dei bot, con l'ultima posizione nota */
  private readonly tracers = new Map<number, { t: number; last: THREE.Vector3 }>();
  private lastStage = '';
  private ended = false;

  constructor(
    scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
    private readonly map: MapDef,
    private readonly movement: MovementParams,
    private readonly fx: Effects,
    private readonly sfx: Sfx,
    private readonly cb: BattleCallbacks,
  ) {
    this.view = new BotView(scene);
    this.zone = new ZoneView(scene);
  }

  get active(): boolean {
    return this.match !== null;
  }

  /** Prepara una nuova partita. Ritorna dove parte il giocatore. */
  async start(opts: { difficulty: Difficulty; faction: string; name: string; loadout: string[]; seed?: number }): Promise<{ pos: Vec3; yaw: number }> {
    this.stop();
    await this.view.load();
    const probe = this.physics.navProbe(this.map.terrain?.seaLevel);
    // la griglia si calcola una volta sola per mappa (circa due decimi di secondo)
    this.nav ??= new NavGrid(this.map.terrain?.half ?? 40, 2, probe);
    const seed = opts.seed ?? Math.floor(Math.random() * 1e9);
    const rng = new Rng(seed);
    const half = this.map.terrain?.half ?? 40;
    const circle = { x: 0, z: -4, r: half * 1.04 };
    // partenze lontane e nascoste l'una all'altra
    const spawns = spreadSpawns(this.nav, 12, rng, { x: 0, z: 0, r: half - 4 }, 32, (a, b) => this.physics.segmentClear(a, b));
    const used = new Set<string>();
    const inits = spawns.map((pos, i) => {
      const faction = i === 0 ? opts.faction : rng.pick(FACTIONS);
      let name = opts.name;
      if (i > 0) {
        do name = rng.pick(NAMES[faction]!);
        while (used.has(name));
      }
      used.add(name);
      return {
        id: i === 0 ? PLAYER_ID : 100 + i,
        name,
        faction,
        bot: i === 0 ? null : opts.difficulty,
        loadout: i === 0 ? opts.loadout : randomLoadout(rng, opts.difficulty),
        pos,
        yaw: rng.next() * Math.PI * 2,
      };
    });
    const sea = this.map.terrain?.seaLevel;
    this.match = new Match(
      {
        raycast: (o, d, t) => this.physics.raycast(o, d, t),
        clear: probe.clear,
        nav: this.nav,
        makeMotor: () => new RapierMotor(this.physics, this.movement),
        movement: this.movement,
      },
      inits,
      circle,
      seed,
      // il cerchio finale non finisce in mare
      (x, z) => (this.map.terrain ? this.map.terrain.height(x, z) > (sea ?? -99) + 0.5 : true) && this.nav!.nearestWalkable(x, z, 3) >= 0,
    );
    this.lastStage = 'wait';
    this.ended = false;
    for (const s of this.match.soldiers) if (s.bot) this.view.add(s);
    const p = this.match.get(PLAYER_ID)!;
    return { pos: { ...p.move.pos }, yaw: inits[0]!.yaw };
  }

  stop(): void {
    this.match?.dispose();
    this.match = null;
    this.view.clear();
    this.zone.update(0, null);
    this.tracers.clear();
  }

  get player() {
    return this.match?.get(PLAYER_ID) ?? null;
  }

  get alive(): number {
    return this.match?.alive.length ?? 0;
  }

  // --- ShootTargets: i colpi del giocatore
  bulletTargets(): BulletTarget[] {
    return this.match ? this.match.bulletTargets().filter((t) => t.id !== PLAYER_ID) : [];
  }

  damage(id: number, amount: number, hit: { zone: HitZone; point: Vec3; weapon: string }): { killed: boolean } | null {
    return this.match?.damage(id, amount, PLAYER_ID, hit.zone, hit.point, hit.weapon) ?? null;
  }

  /** Il giocatore ha sparato: i bot vicini lo sentono. */
  playerFired(def: WeaponDef, eye: Vec3): void {
    const p = this.player;
    if (p?.alive) this.match!.fire(p, def, eye, [], false);
  }

  /** Un passo a 60 Hz. */
  fixedStep(dt: number, playerMove: MoveState, yaw: number, pitch: number, listener: THREE.Vector3, camRight: THREE.Vector3): void {
    const m = this.match;
    if (!m) return;
    m.syncExternal(PLAYER_ID, playerMove, yaw, pitch);
    m.step(dt);
    this.view.afterStep(m.soldiers);
    if (m.zone.stage !== this.lastStage) {
      if (m.zone.stage === 'shrink') this.cb.zoneShrinking();
      this.lastStage = m.zone.stage;
    }

    for (const e of m.events) {
      switch (e.type) {
        case 'shot': {
          if (e.shooter === PLAYER_ID) break;
          const muzzle = this.view.shot(e.shooter);
          const at = new THREE.Vector3(e.origin.x, e.origin.y, e.origin.z);
          const dist = at.distanceTo(listener);
          const pan = at.clone().sub(listener).normalize().dot(camRight);
          this.sfx.shot(e.def.sound.kind, e.def.sound.pitch, e.def.sound.volume, dist, pan * 0.8);
          if (muzzle && dist < 90) this.fx.flashLight(muzzle, e.def.flash * 0.6);
          if (muzzle && dist < 150) {
            for (const b of e.bullets) {
              const head = new THREE.Vector3(b.pos.x, b.pos.y, b.pos.z);
              this.tracers.set(b.id, { t: this.fx.tracer(muzzle, head, b.tracer), last: head });
            }
          }
          break;
        }
        case 'impact': {
          const p = new THREE.Vector3(e.point.x, e.point.y, e.point.z);
          const d = p.distanceTo(listener);
          if (d < 70) this.fx.impact(p, new THREE.Vector3(e.normal.x, e.normal.y, e.normal.z), e.surface);
          if (d < 40) this.sfx.impact(e.surface, d);
          break;
        }
        case 'hit': {
          if (e.victim === PLAYER_ID) {
            this.sfx.hurt(e.damage);
            this.cb.playerHit(e.damage, e.from, e.zone === 'zona');
          } else if (e.zone !== 'zona' && e.attacker !== PLAYER_ID) {
            const p = new THREE.Vector3(e.point.x, e.point.y, e.point.z);
            if (p.distanceTo(listener) < 60) this.fx.impact(p, new THREE.Vector3(0, 1, 0), 'flesh');
          }
          break;
        }
        case 'reload':
          this.view.reload(e.soldier);
          break;
        case 'kill': {
          const v = m.get(e.victim)!;
          const a = m.get(e.attacker);
          this.view.die(e.victim);
          const who = (s: { id: number; name: string }) => `<b class="${s.id === PLAYER_ID ? 'me' : ''}">${esc(s.name)}</b>`;
          if (!a || a === v) this.cb.feed(`${who(v)} è caduto ${e.weapon === 'zona' ? 'nella zona' : ''}`);
          else this.cb.feed(`${who(a)} ha eliminato ${who(v)} · ${esc(e.weapon === 'zona' ? 'zona' : e.weapon)}${e.head ? ' · alla testa' : ''}`);
          if (a?.id === PLAYER_ID && v.id !== PLAYER_ID) this.cb.playerKill(e.head, e.weapon);
          if (e.victim === PLAYER_ID && !this.ended) {
            this.ended = true;
            this.cb.playerOut({ place: v.place, total: m.soldiers.length, kills: v.kills, killer: a && a !== v ? a.name : null, weapon: e.weapon, won: false, time: m.time });
          }
          break;
        }
        case 'end': {
          const p = m.get(PLAYER_ID)!;
          if (e.winner === PLAYER_ID && !this.ended) {
            this.ended = true;
            this.cb.playerOut({ place: 1, total: m.soldiers.length, kills: p.kills, killer: null, weapon: '', won: true, time: m.time });
          }
          break;
        }
      }
    }
    m.events.length = 0;

    // traccianti dei bot: seguono i proiettili finché esistono
    if (this.tracers.size) {
      const live = new Map(m.bullets.map((b) => [b.id, b]));
      for (const [id, tr] of this.tracers) {
        const b = live.get(id);
        if (b) {
          tr.last.set(b.pos.x, b.pos.y, b.pos.z);
          this.fx.moveTracer(tr.t, tr.last, true);
        } else {
          this.fx.moveTracer(tr.t, tr.last, false);
          this.tracers.delete(id);
        }
      }
    }
  }

  frame(dt: number, alpha: number): void {
    const m = this.match;
    if (!m) return;
    this.view.frame(dt, alpha, m.soldiers);
    this.zone.update(dt, m.zone.current);
  }
}
