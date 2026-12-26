/**
 * La modalità battle royale nel client: crea la partita (logica condivisa in @uf/shared),
 * la fa avanzare a passo fisso, e trasforma i suoi eventi in quello che si vede e si sente:
 * bot animati, colpi, traccianti, impatti, zona, registro delle uccisioni, danni subiti.
 */
import * as THREE from 'three';
import {
  BotBrain,
  EMPLACED_GUN,
  GunnerBrain,
  Match,
  NavGrid,
  RapierMotor,
  Rng,
  randomLoadout, villageLoadout,
  SKILLS,
  coverSpots,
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
  type Bullet,
  type Circle,
  type MatchEvent,
  type Soldier,
  type Battery,
  type CoverSpot,
  type EnemyDef,
  type GunDef,
  type MateDef,
  type MatchWorld,
  type NavProbe,
  type AssistTarget,
  GRENADE,
  stepGrenade,
  type Grenade,
} from '@uf/shared';
import type { Sfx } from '../audio/sfx';
import type { ShootTargets } from '../weapons/controller';
import type { Effects } from '../weapons/effects';
import { BotView } from './botView';
import { surfaceAt } from './footsteps';
import { ZoneView } from './zoneView';
import { tr } from '../i18n';

export const PLAYER_ID = 1;

/** Quello che serve per mostrare una partita: la partita locale o la sua copia arrivata dalla rete. */
export interface Arena {
  /** chi sono io */
  me: number;
  soldiers: readonly Soldier[];
  get(id: number): Soldier | undefined;
  bullets: readonly Bullet[];
  events: MatchEvent[];
  time: number;
  zone: { stage: string };
}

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
  /** eliminato, ma la squadra è ancora in gioco: si segue un compagno */
  playerDown?(killer: string | null): void;
  /** ogni eliminazione della partita (chi, da chi, con cosa): serve allo spettatore */
  killed?(victim: number, attacker: number | null, weapon: string, head: boolean): void;
  /** la partita ha un vincitore (per tutti, non solo per chi ha vinto) */
  matchEnd?(): void;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class Battle implements ShootTargets {
  match: Match | null = null;
  protected nav: NavGrid | null = null;
  protected readonly view: BotView;
  private readonly zone: ZoneView;
  /** tracciante di ogni proiettile dei bot, con l'ultima posizione nota */
  private readonly tracers = new Map<number, { t: number; last: THREE.Vector3 }>();
  protected lastStage = '';
  protected ended = false;
  private nextEnemy = 100;
  private coverCache: CoverSpot[] | null = null;
  /** metri percorsi da ogni soldato dall'ultimo passo (per i passi dei bot) */
  private readonly strides = new Map<number, number>();
  /** proiettili che ci sono già passati vicino */
  private readonly whizzed = new Set<number>();
  /** "scossa" da applicare alla visuale (colpi vicini, impatti) */
  onShake: ((amount: number) => void) | null = null;
  /** granate che si vedono volare: copie locali, fatte volare con le stesse regole della partita */
  private readonly nades = new Map<number, { g: Grenade; mesh: THREE.Group; blink: THREE.Mesh }>();
  private readonly nadeGroup = new THREE.Group();

  constructor(
    scene: THREE.Scene,
    protected readonly physics: PhysicsWorld,
    protected readonly map: MapDef,
    protected readonly movement: MovementParams,
    protected readonly fx: Effects,
    private readonly sfx: Sfx,
    private readonly cb: BattleCallbacks,
    /** modelli dei soldati (se diversi da quelli di Ultimo Fronte) */
    looks?: Record<string, string>,
  ) {
    this.view = new BotView(scene, looks);
    this.zone = new ZoneView(scene);
    this.nadeGroup.name = 'Granate';
    scene.add(this.nadeGroup);
  }

  /** Il giocatore lancia una granata (battle royale nel browser). */
  throwGrenade(from: Vec3, vel: Vec3): boolean {
    return this.match?.throwGrenade(PLAYER_ID, from, vel) ?? false;
  }

  /** Modello della granata: corpo verde oliva, leva e spoletta grigie, una lucina rossa che lampeggia. */
  private makeNade(): { mesh: THREE.Group; blink: THREE.Mesh } {
    const mesh = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshStandardMaterial({ color: 0x4b5434, roughness: 0.75 }));
    body.scale.set(1, 1.3, 1);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.035, 8), new THREE.MeshStandardMaterial({ color: 0x6d6d66, metalness: 0.6, roughness: 0.4 }));
    cap.position.y = 0.075;
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.08, 0.02), cap.material);
    lever.position.set(0.045, 0.04, 0);
    lever.rotation.z = -0.25;
    // lucina rossa sempre visibile (anche al buio e dietro l'erba): si capisce subito dov'è
    const blink = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, depthTest: false }));
    blink.renderOrder = 12;
    blink.position.y = 0.1;
    mesh.add(body, cap, lever, blink);
    return { mesh, blink };
  }

  /** Fa volare le granate che si vedono e lampeggia la lucina (più veloce quando sta per scoppiare). */
  private stepNades(dt: number): void {
    for (const [id, n] of this.nades) {
      stepGrenade(n.g, dt, (o, d, t) => this.physics.raycast(o, d, t));
      n.mesh.position.set(n.g.pos.x, n.g.pos.y, n.g.pos.z);
      if (!n.g.rest) n.mesh.rotation.x += dt * 9;
      else n.mesh.rotation.x = 0;
      const rate = n.g.fuse < 1 ? 10 : 4;
      n.blink.visible = Math.sin(n.g.fuse * rate * Math.PI) > 0;
      // se l'esplosione non arriva (evento perso), la si toglie comunque
      if (n.g.fuse < -1.5) this.removeNade(id);
    }
  }

  private removeNade(id: number): void {
    const n = this.nades.get(id);
    if (!n) return;
    this.nadeGroup.remove(n.mesh);
    this.nades.delete(id);
  }

  private clearNades(): void {
    for (const id of [...this.nades.keys()]) this.removeNade(id);
  }

  get active(): boolean {
    return this.match !== null;
  }

  /** Dove si può camminare: le mappe con pericoli (la lava di Quattroventi) lo restringono. */
  protected probe(): NavProbe {
    return this.physics.navProbe(this.map.terrain?.seaLevel);
  }

  /** Il mondo fisico visto dalla partita. La griglia dei percorsi si calcola una volta sola per mappa. */
  protected world(): MatchWorld {
    const probe = this.probe();
    this.nav ??= new NavGrid(this.map.terrain?.half ?? 40, 2, probe);
    return {
      raycast: (o, d, t) => this.physics.raycast(o, d, t),
      clear: probe.clear,
      nav: this.nav,
      makeMotor: () => new RapierMotor(this.physics, this.movement),
      movement: this.movement,
    };
  }

  /** Il punto a terra più vicino in cui si può stare in piedi. */
  ground(x: number, z: number): Vec3 {
    const cell = this.nav!.nearestWalkable(x, z, 8);
    if (cell < 0) throw new Error(`nessun punto percorribile vicino a ${x}, ${z}`);
    const p = this.nav!.point(cell);
    return { x: p.x, y: p.y + 0.1, z: p.z };
  }

  /** Come `ground`, ma non addosso a qualcuno che c'è già. */
  private spare(x: number, z: number): Vec3 {
    const free = (p: Vec3) => this.match!.soldiers.every((s) => Math.hypot(s.move.pos.x - p.x, s.move.pos.z - p.z) > 1.7);
    for (let r = 0; r <= 12; r += 2) for (let a = 0; a < (r ? 8 : 1); a++) {
      const cell = this.nav!.nearestWalkable(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r, 3);
      if (cell < 0) continue;
      const p = this.nav!.point(cell);
      if (free(p)) return { x: p.x, y: p.y + 0.1, z: p.z };
    }
    return this.ground(x, z);
  }

  /** Campagna: in campo c'è solo chi gioca; i nemici li fa arrivare la regia con `addEnemy`. */
  async startMission(opts: { name: string; loadout: string[]; start: { x: number; z: number; yaw: number } }): Promise<{ pos: Vec3; yaw: number }> {
    this.stop();
    await this.view.load();
    const world = this.world();
    const pos = this.ground(opts.start.x, opts.start.z);
    this.match = new Match(
      world,
      [{ id: PLAYER_ID, name: opts.name, faction: 'us', bot: null, team: 1, loadout: opts.loadout, pos, yaw: opts.start.yaw, sturdy: false }],
      { x: 0, z: 0, r: 1e4 },
      Math.floor(Math.random() * 1e9),
      undefined,
      'campaign',
    );
    this.ended = false;
    this.lastStage = 'wait';
    this.nextEnemy = 100;
    return { pos: { ...pos }, yaw: opts.start.yaw };
  }

  /** Ripari della mappa rispetto a queste postazioni (si calcolano una volta). */
  covers(guns: readonly GunDef[]): CoverSpot[] {
    const eye = (g: GunDef) => ({ x: g.x, y: (this.map.terrain?.height(g.x, g.z) ?? 0) + 1.6, z: g.z });
    return (this.coverCache ??= coverSpots(this.map, this.nav!, guns.map(eye), this.physics.navProbe(this.map.terrain?.seaLevel), (a, b) => this.physics.segmentClear(a, b)));
  }

  get grid(): NavGrid {
    return this.nav!;
  }

  /** Un compagno di squadra: resiste ai colpi (cade ferito, non muore) e disturba i nemici più che eliminarli. */
  addMate(def: MateDef, near: { x: number; z: number; yaw: number }): BotBrain {
    const brain = new BotBrain(SKILLS.veterano, new Rng(def.id * 31), def.id);
    const s = this.match!.addSoldier({
      id: def.id, name: def.name, faction: 'us', bot: 'veterano', brain, team: 1, loadout: def.loadout, pos: this.spare(near.x, near.z), yaw: near.yaw,
      sturdy: true, armor: 0.25, punch: 0.35,
    });
    this.view.add(s);
    this.view.label(s.id, s.name);
    return brain;
  }

  /** Un soldato della compagnia: senza nome sopra la testa, e può cadere. */
  addExtra(id: number, near: { x: number; z: number; yaw: number }, loadout: string[]): BotBrain {
    const brain = new BotBrain(SKILLS.recluta, new Rng(id * 17), id);
    this.view.add(this.match!.addSoldier({ id, name: '', faction: 'us', bot: 'recluta', brain, team: 1, loadout, pos: this.spare(near.x, near.z), yaw: near.yaw, armor: 0.6, punch: 0.15 }));
    return brain;
  }

  /** Uno che è già a terra: ferito (si può portare al riparo) o caduto prima che arrivassimo. */
  addFallen(id: number, at: { x: number; z: number; yaw: number }, hurt = false): void {
    const s = this.match!.addSoldier({ id, name: '', faction: 'us', bot: null, team: 1, loadout: ['uf_vire'], pos: { x: at.x, y: (this.map.terrain?.height(at.x, at.z) ?? 0) + 0.02, z: at.z }, yaw: at.yaw });
    this.view.add(s);
    if (hurt) {
      s.down = s.sturdy = true;
      this.view.fall(id);
    } else {
      s.alive = false;
      this.view.die(id);
    }
  }

  /** Mette un soldato in un punto (scene, ferito trascinato). Da chiamare a ogni passo. */
  pose(id: number, p: Vec3, yaw: number): void {
    const s = this.match?.get(id);
    if (!s) return;
    Object.assign(s.move.pos, p);
    Object.assign(s.move.vel, { x: 0, y: 0, z: 0 });
    s.move.grounded = true;
    s.yaw = yaw;
  }

  /** Aggiorna solo le figure, senza far andare avanti la partita (scene). */
  showPoses(): void {
    if (this.match) this.view.afterStep(this.match.soldiers);
  }

  showNames(on: boolean): void {
    this.view.showLabels(on);
  }

  /** Raffica di una postazione contro qualcuno, decisa dalla storia. */
  burst(gun: number, at: Vec3, wide: number): void {
    const m = this.match, g = m?.get(gun);
    if (!m || !g?.alive) return;
    const o = m.eye(g), r = () => (Math.random() - 0.5) * wide;
    const d = new THREE.Vector3(at.x + r() - o.x, at.y + 0.9 + r() * 0.5 - o.y, at.z + r() - o.z).normalize();
    m.fire(g, g.weapons[0]!.def, o, [d], true);
  }

  /** Una mitragliatrice fissa con il suo mitragliere. */
  addGun(def: GunDef, battery: Battery): { id: number; brain: GunnerBrain } {
    const id = this.nextEnemy++;
    const brain = new GunnerBrain(def, battery, new Rng(Math.floor(Math.random() * 1e9)));
    const y = (this.map.terrain?.height(def.x, def.z) ?? 0) + 0.05;
    const s = this.match!.addSoldier({ id, name: 'Mitragliere', faction: 'de', bot: 'veterano', brain, team: 2, loadout: [EMPLACED_GUN], pos: { x: def.x, y, z: def.z }, yaw: def.yaw,
      // spunta solo la testa, da lontano: tre colpi a segno bastano
      armor: 2.4 });
    this.view.add(s);
    return { id, brain };
  }

  /** Fa arrivare un nemico della missione. Ritorna il suo numero. */
  addEnemy(def: EnemyDef, difficulty: Difficulty): number {
    const m = this.match!;
    const id = this.nextEnemy++;
    // Brandt è il nostro sergente: un nemico con lo stesso nome confonderebbe
    const names = NAMES.de!.filter((n) => n !== 'Brandt');
    const p = m.get(PLAYER_ID)!.move.pos;
    const s = m.addSoldier({
      id, name: names[id % names.length]!, faction: 'de', bot: difficulty, team: 2, loadout: def.loadout,
      pos: this.ground(def.x, def.z),
      yaw: Math.atan2(-(p.x - def.x), -(p.z - def.z)),
      ...(def.guard ? { guard: { x: def.x, z: def.z, r: def.guard } } : {}),
    });
    this.view.add(s);
    return id;
  }

  /** Prepara una nuova partita. Ritorna dove parte il giocatore. */
  async start(opts: { difficulty: Difficulty; faction: string; name: string; loadout: string[]; seed?: number }): Promise<{ pos: Vec3; yaw: number }> {
    this.stop();
    await this.view.load();
    const world = this.world();
    const nav = world.nav;
    const seed = opts.seed ?? Math.floor(Math.random() * 1e9);
    const rng = new Rng(seed);
    const half = this.map.terrain?.half ?? 40;
    const circle = { x: 0, z: -4, r: half * 1.04 };
    // partenze lontane e nascoste l'una all'altra
    const spawns = spreadSpawns(nav, 12, rng, { x: 0, z: 0, r: half - 4 }, 32, (a, b) => this.physics.segmentClear(a, b));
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
        loadout: i === 0 ? opts.loadout : this.map.supplies ? villageLoadout([],rng) : randomLoadout(rng, opts.difficulty),
        pos,
        yaw: rng.next() * Math.PI * 2,
      };
    });
    const sea = this.map.terrain?.seaLevel;
    this.match = new Match(
      world,
      inits,
      circle,
      seed,
      // il cerchio finale non finisce in mare
      (x, z) => (this.map.terrain ? this.map.terrain.height(x, z) > (sea ?? -99) + 0.5 : true) && nav.nearestWalkable(x, z, 3) >= 0,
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
    this.clearNades();
  }

  get player() {
    return this.match?.get(PLAYER_ID) ?? null;
  }

  get alive(): number {
    return this.match?.alive.length ?? 0;
  }

  // --- ShootTargets: i colpi del giocatore
  bulletTargets(): BulletTarget[] {
    // in missione i colpi attraversano i compagni: in mezzo alla squadra si spara senza bloccarsi
    if (this.match?.rules === 'campaign') return this.match.bulletTargets(1);
    return this.match ? this.match.bulletTargets().filter((t) => t.id !== PLAYER_ID) : [];
  }

  damage(id: number, amount: number, hit: { zone: HitZone; point: Vec3; weapon: string; distance: number }): { killed: boolean } | null {
    return this.match?.damage(id, amount, PLAYER_ID, hit.zone, hit.point, hit.weapon) ?? null;
  }

  /** Il giocatore ha sparato: i bot vicini lo sentono. */
  playerFired(def: WeaponDef, eye: Vec3): void {
    const p = this.player;
    if (p?.alive) this.match!.fire(p, def, eye, [], false);
  }

  /** Un passo a 60 Hz. */
  fixedStep(dt: number, playerMove: MoveState, yaw: number, pitch: number, listener: THREE.Vector3): void {
    const m = this.match;
    if (!m) return;
    m.syncExternal(PLAYER_ID, playerMove, yaw, pitch);
    m.step(dt);
    this.present(Object.assign(m, { me: PLAYER_ID }), dt, listener);
  }

  /**
   * Trasforma gli eventi di una partita (locale o arrivata dalla rete) in quello che si vede e
   * si sente: spari, traccianti, impatti, colpi subiti, eliminazioni, passi, proiettili vicini.
   */
  present(m: Arena, dt: number, listener: THREE.Vector3): void {
    const me = m.me;
    this.view.afterStep(m.soldiers);
    this.stepNades(dt);
    if (m.zone.stage !== this.lastStage) {
      if (m.zone.stage === 'shrink') this.cb.zoneShrinking();
      this.lastStage = m.zone.stage;
    }

    for (const e of m.events) {
      switch (e.type) {
        case 'shot': {
          if (e.shooter === me) break;
          const muzzle = this.view.shot(e.shooter);
          const at = new THREE.Vector3(e.origin.x, e.origin.y, e.origin.z);
          const dist = at.distanceTo(listener);
          this.sfx.shotAt(e.def.sound.kind, e.def.sound.pitch, e.def.sound.volume, muzzle ?? at);
          if (dist < 6) this.onShake?.(0.15 * (1 - dist / 6));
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
          this.sfx.impactAt(e.surface, p);
          // colpi che arrivano a un passo da noi: la visuale sobbalza
          if (d < 3 && e.bullet.owner !== me) this.onShake?.(0.25 * (1 - d / 3));
          break;
        }
        case 'hit': {
          // nemico colpito da me: la sua barra della vita compare per qualche secondo
          if (e.attacker === me && e.victim !== me) this.view.reveal(e.victim, 3);
          if (e.victim === me) {
            this.sfx.hurt(e.damage);
            this.cb.playerHit(e.damage, e.from, e.zone === 'zona');
          } else if (e.zone !== 'zona' && e.attacker !== me) {
            const p = new THREE.Vector3(e.point.x, e.point.y, e.point.z);
            if (p.distanceTo(listener) < 60) this.fx.impact(p, new THREE.Vector3(0, 1, 0), 'flesh');
          }
          break;
        }
        case 'reload': {
          this.view.reload(e.soldier);
          const s = m.get(e.soldier);
          if (s) this.sfx.reloadAt({ x: s.move.pos.x, y: s.move.pos.y + 1.2, z: s.move.pos.z });
          break;
        }
        case 'down':
          this.view.fall(e.soldier);
          break;
        case 'revive':
          this.view.rise(e.soldier);
          break;
        case 'kill': {
          const v = m.get(e.victim)!;
          const a = m.get(e.attacker);
          this.view.die(e.victim);
          this.cb.killed?.(e.victim, a && a !== v ? a.id : null, e.weapon, !!e.head);
          const myTeam = m.get(me)?.team;
          // in missione contano solo i nemici: i nostri che cadono non sono righe di un elenco
          const quiet = v.team === myTeam && this.match?.rules === 'campaign';
          const who = (s: { id: number; name: string; team: number }) => `<b class="${s.id === me ? 'me' : s.team === myTeam ? 'mate' : ''}">${esc(tr(s.name))}</b>`;
          if (!quiet) {
            if (!a || a === v) this.cb.feed(e.weapon === 'zona' ? tr('{nome} è caduto nella zona', { nome: who(v) }) : tr('{nome} è caduto', { nome: who(v) }));
            else this.cb.feed(`${tr('{chi} ha eliminato {nome}', { chi: who(a), nome: who(v) })}${e.weapon && e.weapon !== 'zona' ? ` · ${esc(tr(e.weapon))}` : ''}${e.head ? ` · ${tr('alla testa')}` : ''}`);
          }
          if (a?.id === me && v.id !== me) this.cb.playerKill(e.head, e.weapon);
          // la squadra è fuori quando cade l'ultimo: allora finisce anche per me
          const mine = m.get(me);
          const teamAlive = mine ? m.soldiers.some((s) => s.alive && s.team === mine.team) : false;
          // nell'arena si rinasce: nessuno è mai «fuori»
          if (this.match?.rules === 'arena') break;
          if (e.victim === me && teamAlive) this.cb.playerDown?.(a && a !== v ? a.name : null);
          if (mine && v.team === mine.team && !teamAlive && !this.ended) {
            this.ended = true;
            this.cb.playerOut({ place: mine.place || v.place, total: m.soldiers.length, kills: mine.kills, killer: e.victim === me && a && a !== v ? a.name : null, weapon: e.victim === me ? e.weapon : '', won: false, time: m.time });
          }
          break;
        }
        case 'grenade': {
          // copia locale: vola da sola con le stesse regole; l'esplosione la decide la partita
          if (this.nades.has(e.id)) break;
          const n = this.makeNade();
          n.mesh.position.set(e.pos.x, e.pos.y, e.pos.z);
          this.nadeGroup.add(n.mesh);
          this.nades.set(e.id, { g: { id: e.id, owner: e.owner, pos: { ...e.pos }, vel: { ...e.vel }, fuse: GRENADE.fuse, rest: false }, ...n });
          break;
        }
        case 'blast': {
          this.removeNade(e.id);
          const at = new THREE.Vector3(e.pos.x, e.pos.y, e.pos.z);
          this.fx.blast(at, 1.1, 0x6d6152);
          this.sfx.blast(e.pos, 0.85);
          const d = at.distanceTo(listener);
          if (d < 18) this.onShake?.(0.7 * (1 - d / 18));
          break;
        }
        case 'end': {
          this.cb.matchEnd?.();
          const p = m.get(me)!;
          if (e.team === p.team && !this.ended) {
            this.ended = true;
            this.cb.playerOut({ place: 1, total: m.soldiers.length, kills: p.kills, killer: null, weapon: '', won: true, time: m.time });
          }
          break;
        }
      }
    }
    m.events.length = 0;

    // proiettili che passano vicino alla testa: schiocco
    const mine = m.get(me);
    if (mine?.alive) {
      const head = { x: mine.move.pos.x, y: mine.move.pos.y + 1.55, z: mine.move.pos.z };
      for (const b of m.bullets) {
        if (b.owner === me || this.whizzed.has(b.id)) continue;
        // tratto percorso in questo passo: dalla posizione precedente a quella attuale
        const ax = b.pos.x - b.vel.x * dt, ay = b.pos.y - b.vel.y * dt, az = b.pos.z - b.vel.z * dt;
        const dx = b.pos.x - ax, dy = b.pos.y - ay, dz = b.pos.z - az;
        const len2 = dx * dx + dy * dy + dz * dz || 1;
        const k = Math.max(0, Math.min(1, ((head.x - ax) * dx + (head.y - ay) * dy + (head.z - az) * dz) / len2));
        const c = { x: ax + dx * k, y: ay + dy * k, z: az + dz * k };
        const dist = Math.hypot(c.x - head.x, c.y - head.y, c.z - head.z);
        if (dist < 2.2) {
          this.whizzed.add(b.id);
          this.sfx.flyby(c, 1 - dist / 2.2);
          this.onShake?.(0.08 * (1 - dist / 2.2));
        }
      }
      if (this.whizzed.size > 400) this.whizzed.clear();
    }

    // passi degli altri soldati: un passo ogni falcata percorsa a terra
    for (const s of m.soldiers) {
      if (s.id === me || !s.alive || !s.move.grounded || s.move.sliding) continue;
      const sp = Math.hypot(s.move.vel.x, s.move.vel.z);
      if (sp < 0.5) continue;
      const acc = (this.strides.get(s.id) ?? 0) + sp * dt;
      const stride = s.move.crouching ? 0.9 : sp > 6.5 ? 2.2 : 1.6;
      if (acc >= stride) {
        const p = s.move.pos;
        const vol = s.move.crouching ? 0.15 : 0.35 + 0.3 * Math.min(1, sp / 8.5);
        this.sfx.stepAt(surfaceAt(this.map, p.x, p.y, p.z), { x: p.x, y: p.y + 0.1, z: p.z }, vol);
        this.strides.set(s.id, acc - stride);
      } else this.strides.set(s.id, acc);
    }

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

  /** posizione della telecamera, da aggiornare prima di `frame` */
  get eye(): THREE.Vector3 {
    return this.view.eye;
  }

  frame(dt: number, alpha: number): void {
    const m = this.match;
    if (!m) return;
    this.view.frame(dt, alpha, m.soldiers);
    this.zone.update(dt, m.rules === 'br' ? m.zone.current : null);
  }

  // --- partita che arriva dalla rete: la simula il server, qui la si mostra soltanto

  /** Prepara i soldati da mostrare (tutti tranne sé stessi). */
  async beginExternal(soldiers: readonly Soldier[], me: number): Promise<void> {
    this.stop();
    await this.view.load();
    this.ended = false;
    this.lastStage = 'wait';
    for (const s of soldiers) if (s.id !== me) this.view.add(s);
  }

  /** Da chiamare dopo aver aggiornato posizioni e stati dei soldati (a ogni passo). */
  externalStep(m: Arena, dt: number, listener: THREE.Vector3): void {
    // present() fa già avanzare le posizioni (afterStep): chiamarlo due volte azzerava
    // l'interpolazione e gli altri soldati si muovevano a scatti
    this.present(m, dt, listener);
  }

  /** Le posizioni dei soldati arrivano già calcolate per questo istante (vedi NetGame.interpolate). */
  externalFrame(dt: number, soldiers: readonly Soldier[], zone: Circle | null): void {
    this.view.frame(dt, 1, soldiers, true);
    this.zone.update(dt, zone);
  }

  /**
   * Nemico inquadrato dal mirino (al centro, a vista): ne mostra la barra della vita.
   * Da chiamare a ogni fotogramma con la telecamera del giocatore.
   */
  aimReveal(camera: THREE.Camera, soldiers: readonly Soldier[], me: number): void {
    const mine = soldiers.find((s) => s.id === me);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const cam = camera.position;
    let best: { s: Soldier; a: number } | null = null;
    for (const s of soldiers) {
      if (!s.alive || s.id === me || (mine && s.team === mine.team)) continue;
      const dx = s.move.pos.x - cam.x, dy = s.move.pos.y + 1.2 - cam.y, dz = s.move.pos.z - cam.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > 150 || d < 0.5) continue;
      const a = Math.acos(Math.max(-1, Math.min(1, (dx * fwd.x + dy * fwd.y + dz * fwd.z) / d)));
      // dentro la sagoma (circa 45 cm dal centro del corpo) o almeno 1,2°
      if (a > Math.max(0.021, Math.atan(0.45 / d))) continue;
      if (!best || a < best.a) best = { s, a };
    }
    if (!best) return;
    const p = best.s.move.pos;
    if (this.physics.segmentClear({ x: cam.x, y: cam.y, z: cam.z }, { x: p.x, y: p.y + 1.2, z: p.z })) this.view.reveal(best.s.id, 0.5);
  }

  /**
   * Nemici per la mira assistita: il punto che si vede di ognuno.
   * `alpha`: frazione del passo, per usare la posizione che si vede sullo schermo (non quella dell'ultimo passo).
   */
  assistTargets(alpha = 1): AssistTarget[] {
    const m = this.match;
    return m ? this.assistTargetsOf(m.soldiers, PLAYER_ID, alpha) : [];
  }

  /** Come sopra, ma con i soldati dati (in LAN arrivano dal server) e il nostro id. */
  assistTargetsOf(soldiers: readonly Soldier[], me: number, alpha?: number): AssistTarget[] {
    const mine = soldiers.find((s) => s.id === me);
    if (!mine) return [];
    return soldiers.filter((s) => s.alive && !s.down && s.team !== mine.team).map((s) => {
      const p = (alpha !== undefined ? this.view.smoothPos(s.id, alpha) : null) ?? s.move.pos;
      const at = (h: number) => ({ x: p.x, y: p.y + h, z: p.z });
      // dei mitraglieri spuntano solo testa e spalle; degli altri prima il petto, poi la testa
      const heights = s.weapons[0]?.def.id === EMPLACED_GUN ? [1.5] : s.move.crouching ? [0.7, 1] : [1.25, 1.65];
      return { id: s.id, points: heights.map(at), vel: s.move.vel };
    });
  }

  /**
   * Avversari vivi, nella posizione in cui si vedono (modalità nascosta: rettangoli e aggancio).
   * `alpha`: come in assistTargets; in LAN le posizioni sono già di questo istante.
   */
  enemiesOf(soldiers: readonly Soldier[], me: number, alpha?: number): { id: number; name: string; pos: Vec3; vel: Vec3; crouching: boolean; health: number }[] {
    const mine = soldiers.find((s) => s.id === me);
    if (!mine) return [];
    return soldiers
      .filter((s) => s.alive && !s.down && s.id !== me && s.team !== mine.team)
      .map((s) => ({
        id: s.id,
        name: tr(s.name),
        pos: (alpha !== undefined ? this.view.smoothPos(s.id, alpha) : null) ?? { ...s.move.pos },
        vel: s.move.vel,
        crouching: s.move.crouching,
        health: s.health,
      }));
  }

  inSight(a: Vec3, b: Vec3): boolean {
    return this.physics.segmentClear(a, b);
  }

  /** Compagno vivo da seguire con la visuale dopo essere stati eliminati. */
  mateToFollow(m: Arena): Soldier | null {
    const mine = m.get(m.me);
    if (!mine) return null;
    return m.soldiers.find((s) => s.alive && s.id !== m.me && s.team === mine.team) ?? null;
  }

  /**
   * Nomi sopra la testa in LAN: azzurri i compagni (anche dietro i muri),
   * rossi gli avversari (solo quando si vedono).
   */
  labelMates(m: Arena): void {
    const mine = m.get(m.me);
    if (!mine) return;
    for (const s of m.soldiers) {
      if (s.id === m.me || !s.name) continue;
      this.view.label(s.id, tr(s.name), s.team === mine.team ? 'mate' : 'enemy');
    }
  }

  endExternal(): void {
    this.view.clear();
    this.zone.update(0, null);
    this.tracers.clear();
    this.clearNades();
  }
}
