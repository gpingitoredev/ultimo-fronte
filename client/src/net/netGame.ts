/**
 * Partita in rete (LAN) vista dal client.
 *
 * - Il server decide tutto (movimento, colpi, danni, zona, bot).
 * - Il proprio movimento viene PREVISTO subito (stessa funzione del server), così non si sente
 *   il ritardo; ogni comando ha un numero. Quando arriva un'istantanea si riparte dallo stato
 *   del server e si rigiocano i comandi che il server non ha ancora confermato.
 * - Gli altri soldati si mostrano con 100 ms di ritardo, interpolando tra due istantanee:
 *   così si muovono fluidi anche se le istantanee arrivano "solo" 30 volte al secondo.
 * - Gli eventi del server (spari, colpi, eliminazioni) diventano gli stessi eventi della
 *   partita locale, e li mostra lo stesso codice (Battle.present).
 */
import {
  F_ALIVE,
  F_CROUCH,
  F_GROUNDED,
  F_SLIDE,
  FIXED_DT,
  GRENADE,
  v3,
  createMoveState,
  createWeaponState,
  fireBullet,
  getWeapon,
  stepBullet,
  stepMovement,
  type Bullet,
  type BulletTarget,
  type CharacterMotor,
  type ClientMsg,
  type Difficulty,
  type HitZone,
  type LobbyPlayer,
  type MatchEvent,
  type MatchLength,
  type MovementParams,
  type MoveInput,
  type MoveState,
  type Grant,
  type NetCmd,
  type NetEvent,
  type NetSoldier,
  type PhysicsWorld,
  type RoomState,
  type ServerMsg,
  type TeamMode,
  type Soldier,
  type Vec3,
} from '@uf/shared';
import type { Arena } from '../game/battle';
import type { ShootTargets } from '../weapons/controller';
import { tr } from '../i18n';

/** ritardo con cui si mostrano gli altri (s) */
const INTERP_DELAY = 0.1;

export interface NetCallbacks {
  lobby(state: RoomState, players: LobbyPlayer[], countdown: number, difficulty: Difficulty, mode: TeamMode, size: number, length: MatchLength): void;
  start(spawn: { pos: Vec3; yaw: number }, loadout: string[]): void;
  /** un mio colpo è andato a segno (deciso dal server) */
  myHit(zone: HitZone | 'zona', damage: number, killed: boolean, point: Vec3): void;
  collected(id:number, grant?: Grant):void;
  closed(reason: string): void;
}

interface Snap {
  time: number;
  sol: Map<number, NetSoldier>;
}

const vec = (a: [number, number, number]): Vec3 => ({ x: a[0], y: a[1], z: a[2] });

export class NetGame implements ShootTargets, Arena {
  private ws: WebSocket | null = null;
  me = 0;
  address = '';
  inMatch = false;
  // --- Arena (quello che serve per mostrare la partita)
  soldiers: Soldier[] = [];
  private readonly byId = new Map<number, Soldier>();
  bullets: Bullet[] = [];
  events: MatchEvent[] = [];
  time = 0;
  zone = { stage: 'wait' as 'wait' | 'shrink' | 'closed', current: { x: 0, z: 0, r: 80 }, next: { x: 0, z: 0, r: 50 }, timeLeft: 0, dps: 0 };
  alive = 0;
  health = 100;
  kills = 0;
  /** granate in tasca (le conta il server) */
  grenades = 0;
  // --- previsione
  private seq = 0;
  private pending: { seq: number; move: MoveInput }[] = [];
  private serverMove: MoveState | null = null;
  private ack = -1;
  // --- interpolazione
  private readonly snaps: Snap[] = [];
  /** differenza tra l'orologio del server e il nostro (s) */
  private clockOffset: number | null = null;
  private readonly incoming: NetEvent[] = [];
  private readonly proxies = new Map<number, { set(p: Vec3, crouch: boolean): void; remove(): void }>();

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly cb: NetCallbacks,
  ) {}

  /**
   * Indirizzo del server: sempre la stessa origine della pagina (/ws). Con "pnpm lan" il server
   * serve sia il gioco sia la partita; con "pnpm dev" Vite inoltra /ws al server sulla porta 8080.
   */
  static url(): string {
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  }

  connect(hello: { name: string; faction: string; loadout: string[] }): Promise<void> {
    this.disconnect();
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(NetGame.url());
      this.ws = ws;
      let opened = false;
      ws.onopen = () => {
        opened = true;
        this.send({ t: 'hello', ...hello });
        resolve();
      };
      ws.onerror = () => {
        if (!opened) reject(new Error(tr('Server non raggiungibile')));
      };
      ws.onclose = (e) => {
        if (this.ws === ws) {
          this.ws = null;
          this.leaveMatch();
          if (opened) this.cb.closed(tr(e.reason) || tr('Collegamento interrotto'));
        }
      };
      ws.onmessage = (e) => this.onMessage(JSON.parse(String(e.data)) as ServerMsg);
    });
  }

  disconnect(): void {
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    this.leaveMatch();
  }

  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  requestStart(difficulty: Difficulty, mode: TeamMode, size: number, length: MatchLength): void {
    this.send({ t: 'start', difficulty, mode, size, length });
  }

  /** caricatore che non finisce (modalità nascosta) */
  private bottomless = false;

  /** Chiede al server il caricatore che non finisce (vale anche per le partite successive). */
  setBottomless(on: boolean): void {
    if (on === this.bottomless) return;
    this.bottomless = on;
    this.send({ t: 'cfg', b: on });
  }

  /** Lancia una granata: la decide il server (che la toglie dalla tasca e la fa esplodere). */
  throwGrenade(from: Vec3, vel: Vec3): void {
    if (!this.inMatch || this.grenades <= 0) return;
    this.send({ t: 'nade', o: v3(from), v: v3(vel) });
    // si toglie subito anche qui, così la scritta in basso non aspetta il server
    this.grenades--;
  }

  setLoadout(loadout: string[]): void {
    this.send({ t: 'loadout', loadout });
  }

  collect(id:number):void { if(this.inMatch)this.send({t:'collect',id}); }

  private send(m: ClientMsg): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  // ------------------------------------------------------------------ messaggi del server

  private onMessage(m: ServerMsg): void {
    switch (m.t) {
      case 'welcome':
        this.me = m.id;
        // riconnessione: il server non ricorda le preferenze, si rimandano
        if (this.bottomless) this.send({ t: 'cfg', b: true });
        // indirizzo da condividere: l'IP del PC che ospita con la porta da cui si sta giocando
        try {
          const ip = new URL(m.address).hostname;
          this.address = `${location.protocol}//${ip}${location.port ? `:${location.port}` : ''}`;
        } catch {
          this.address = m.address;
        }
        break;
      case 'lobby':
        this.cb.lobby(m.state, m.players, m.countdown, m.difficulty, m.mode, m.size, m.length);
        break;
      case 'start':
        this.beginMatch(m.roster, m.loadout);
        this.cb.start({ pos: vec(m.spawn.pos), yaw: m.spawn.yaw }, m.loadout);
        break;
      case 'collected':
        if(this.inMatch)this.cb.collected(m.id,m.who===this.me?m.grant:undefined);
        break;
      case 'snap':
        this.onSnap(m);
        break;
      case 'ev':
        this.incoming.push(...m.list);
        break;
      case 'over':
        break;
    }
  }

  private beginMatch(roster: { id: number; name: string; faction: string; bot: boolean; team: number }[], loadout: string[]): void {
    this.leaveMatch();
    this.inMatch = true;
    this.seq = 0;
    this.ack = -1;
    this.pending = [];
    this.serverMove = null;
    this.snaps.length = 0;
    this.clockOffset = null;
    this.health = 100;
    this.kills = 0;
    this.grenades = GRENADE.start;
    for (const r of roster) {
      const s: Soldier = {
        id: r.id,
        name: r.name,
        faction: r.faction,
        bot: null,
        move: createMoveState(),
        motor: null,
        sturdy: false,
        down: false,
        downFor: 0,
        armor: 1,
        punch: 1,
        yaw: 0,
        pitch: 0,
        weapons: [createWeaponState(getWeapon(r.id === this.me ? loadout[0] ?? 'assaultrifle_2' : 'assaultrifle_2'))],
        active: 0,
        ads: 0,
        health: 100,
        alive: true,
        kills: 0,
        place: 0,
        team: r.team,
        lastHit: null,
        heard: [],
        firedAt: -1,
        lastSeq: -1,
        grenades: 0,
        nextThrow: 0,
        bottomless: false,
        guarded: false,
        speed: 1,
      };
      this.soldiers.push(s);
      this.byId.set(s.id, s);
      if (r.id !== this.me) this.proxies.set(r.id, this.physics.addProxyCapsule());
    }
    this.alive = roster.length;
  }

  leaveMatch(): void {
    this.inMatch = false;
    for (const p of this.proxies.values()) p.remove();
    this.proxies.clear();
    this.soldiers = [];
    this.byId.clear();
    this.bullets = [];
    this.events.length = 0;
    this.incoming.length = 0;
  }

  get(id: number): Soldier | undefined {
    return this.byId.get(id);
  }

  private onSnap(m: Extract<ServerMsg, { t: 'snap' }>): void {
    if (!this.inMatch) return;
    const now = performance.now() / 1000;
    // stima (ammorbidita) dello scarto tra gli orologi
    const off = m.time - now;
    this.clockOffset = this.clockOffset === null ? off : this.clockOffset + (off - this.clockOffset) * 0.05;
    this.time = m.time;
    this.snaps.push({ time: m.time, sol: new Map(m.sol.map((s) => [s[0], s])) });
    if (this.snaps.length > 40) this.snaps.shift();
    this.ack = m.ack;
    if (m.me) {
      this.serverMove = m.me.move;
      this.health = m.me.health;
      this.kills = m.me.kills;
      this.grenades = m.me.grenades ?? this.grenades;
    }
    const z = m.zone;
    this.zone.current = { x: z.c[0], z: z.c[1], r: z.c[2] };
    this.zone.next = { x: z.n[0], z: z.n[1], r: z.n[2] };
    this.zone.stage = z.stage;
    this.zone.timeLeft = z.left;
    this.zone.dps = z.dps;
    this.alive = m.alive;
  }

  // ------------------------------------------------------------------ ogni passo (60 Hz)

  /**
   * Riallineamento: se è arrivato uno stato del server, si riparte da lì e si rigiocano
   * i comandi non ancora confermati. Da chiamare prima di simulare il nuovo passo.
   */
  reconcile(state: MoveState, motor: CharacterMotor, params: MovementParams): void {
    if (!this.serverMove) return;
    const sm = this.serverMove;
    this.serverMove = null;
    this.pending = this.pending.filter((p) => p.seq > this.ack);
    const before = { ...state.pos };
    Object.assign(state, { ...sm, vault:sm.vault, pos: { ...sm.pos }, vel: { ...sm.vel } });
    for (const p of this.pending) stepMovement(state, p.move, FIXED_DT, params, motor);
    // differenze minime (arrotondamenti): si tiene la previsione per evitare tremolii
    const err = Math.hypot(state.pos.x - before.x, state.pos.y - before.y, state.pos.z - before.z);
    if (err < 0.03) state.pos = before;
  }

  /** Manda il comando di questo passo (già applicato in locale). */
  sendCmd(move: MoveInput, yaw: number, pitch: number, trigger: boolean, reload: boolean, slot: number): void {
    if (!this.inMatch) return;
    this.seq++;
    this.pending.push({ seq: this.seq, move: { ...move } });
    if (this.pending.length > 240) this.pending.shift();
    const c: NetCmd = {
      s: this.seq,
      f: round(move.forward),
      r: round(move.right),
      y: round(yaw, 4),
      p: round(pitch, 4),
      j: move.jump,
      c: move.crouch,
      a: move.aim,
      t: trigger,
      l: reload,
      w: slot,
    };
    this.send({ t: 'cmd', list: [c] });
  }

  /** Aggiorna gli altri soldati (interpolati), i proiettili di contorno e gli eventi del passo. */
  step(dt: number, myMove: MoveState, myYaw: number): void {
    if (!this.inMatch) return;
    const mine = this.byId.get(this.me);
    if (mine) {
      mine.move = myMove;
      mine.yaw = myYaw;
      mine.health = this.health;
      mine.kills = this.kills;
    }
    this.interpolate();
    this.translateEvents();
    // proiettili degli altri: solo per traccianti e "schiocchi" (impatti e danni li decide il server)
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]!;
      const r = stepBullet(b, dt, (o, d, t) => this.physics.raycast(o, d, t), []);
      if (r) this.bullets.splice(i, 1);
    }
  }

  /**
   * Posizioni degli altri soldati in questo istante. Si chiama a ogni passo e anche a ogni
   * fotogramma, così il movimento è fluido anche con schermi a 120/144 Hz.
   */
  interpolate(): void {
    if (this.clockOffset === null || this.snaps.length === 0) return;
    const t = performance.now() / 1000 + this.clockOffset - INTERP_DELAY;
    let a = this.snaps[0]!, b = this.snaps[this.snaps.length - 1]!;
    for (let i = 0; i < this.snaps.length - 1; i++) {
      if (this.snaps[i]!.time <= t && this.snaps[i + 1]!.time >= t) {
        a = this.snaps[i]!;
        b = this.snaps[i + 1]!;
        break;
      }
    }
    const k = b.time > a.time ? Math.max(0, Math.min(1, (t - a.time) / (b.time - a.time))) : 1;
    // istantanea in ritardo (rete o PC impegnato): invece di fermarli di colpo si lasciano
    // proseguire con la loro velocità, per al massimo un decimo di secondo
    const ahead = k >= 1 ? Math.max(0, Math.min(0.1, t - b.time)) : 0;
    for (const s of this.soldiers) {
      if (s.id === this.me) continue;
      const sa = a.sol.get(s.id), sb = b.sol.get(s.id);
      if (!sb) continue;
      const src = sa ?? sb;
      const l = (i: number) => src[i] as number + ((sb[i] as number) - (src[i] as number)) * k;
      s.move.pos = { x: l(1) + sb[4] * ahead, y: l(2) + (sb[9] & F_GROUNDED ? 0 : sb[5] * ahead), z: l(3) + sb[6] * ahead };
      s.move.vel = { x: sb[4], y: sb[5], z: sb[6] };
      let dy = sb[7] - src[7];
      if (dy > Math.PI) dy -= Math.PI * 2;
      if (dy < -Math.PI) dy += Math.PI * 2;
      s.yaw = src[7] + dy * k;
      s.pitch = l(8);
      const f = sb[9];
      s.alive = (f & F_ALIVE) !== 0;
      s.move.grounded = (f & F_GROUNDED) !== 0;
      s.move.crouching = (f & F_CROUCH) !== 0;
      s.move.sliding = (f & F_SLIDE) !== 0;
      s.health = sb[11];
      if (sb[10] && s.weapons[0]!.def.id !== sb[10]) s.weapons[0] = createWeaponState(getWeapon(sb[10]));
      const proxy = this.proxies.get(s.id);
      if (proxy) {
        if (s.alive) proxy.set(s.move.pos, s.move.crouching);
        else {
          proxy.remove();
          this.proxies.delete(s.id);
        }
      }
    }
  }

  private translateEvents(): void {
    for (const e of this.incoming.splice(0)) {
      switch (e.e) {
        case 'shot': {
          if (e.s === this.me) break; // i miei spari li mostra già l'arma in prima persona
          const def = getWeapon(e.w);
          const origin = vec(e.o);
          const bullets = e.d.map((d) => fireBullet(def, e.s, origin, vec(d), e.tr));
          this.bullets.push(...bullets);
          this.events.push({ type: 'shot', shooter: e.s, def, origin, bullets });
          break;
        }
        case 'impact':
          if (e.o === this.me) break; // già mostrato dal proiettile locale
          this.events.push({ type: 'impact', point: vec(e.p), normal: vec(e.n), surface: e.su, bullet: { owner: e.o } as Bullet });
          break;
        case 'hit':
          if (e.a === this.me && e.v !== this.me) this.cb.myHit(e.z, e.dmg, e.k, vec(e.p));
          this.events.push({ type: 'hit', victim: e.v, attacker: e.a, damage: e.dmg, zone: e.z, point: vec(e.p), killed: e.k, from: vec(e.f) });
          break;
        case 'kill': {
          const v = this.byId.get(e.v);
          if (v) {
            v.alive = false;
            v.place = e.pl;
            if (v.id === this.me) v.kills = this.kills;
          }
          const a = this.byId.get(e.a);
          if (a && a !== v && a.id !== this.me) a.kills++;
          this.events.push({ type: 'kill', victim: e.v, attacker: e.a, weapon: e.w, head: e.h, place: e.pl });
          break;
        }
        case 'reload':
          this.events.push({ type: 'reload', soldier: e.s, def: this.byId.get(e.s)?.weapons[0]!.def ?? getWeapon('assaultrifle_2') });
          break;
        case 'end': {
          const w = this.byId.get(e.w);
          if (w) w.place = 1;
          if (e.w === this.me) {
            const me = this.byId.get(this.me);
            if (me) me.kills = this.kills;
          }
          for (const s of this.soldiers) if (s.team === e.tm) s.place = 1;
          this.events.push({ type: 'end', winner: e.w, team: e.tm });
          break;
        }
        case 'nade':
          this.events.push({ type: 'grenade', id: e.i, owner: e.s, pos: vec(e.p), vel: vec(e.v) });
          break;
        case 'blast':
          this.events.push({ type: 'blast', id: e.i, owner: e.s, pos: vec(e.p) });
          break;
      }
    }
  }

  // ------------------------------------------------------------------ ShootTargets

  /** I miei proiettili locali si fermano sugli altri (per gli effetti), ma il danno lo decide il server. */
  bulletTargets(): BulletTarget[] {
    return this.soldiers
      .filter((s) => s.alive && s.id !== this.me)
      .map((s) => ({ id: s.id, pose: { pos: s.move.pos, yaw: s.yaw, crouch: s.move.crouching ? 1 : 0 } }));
  }

  /**
   * Colpo "a favore di chi spara": vediamo gli altri con 100 ms di ritardo, quindi è il nostro
   * proiettile a decidere se li abbiamo presi. Lo diciamo al server, che controlla e applica
   * il danno; la conferma (segnale e suono) arriva con l'evento del server.
   */
  damage(id: number, _amount: number, hit: { zone: HitZone; distance: number }): { killed: boolean } | null {
    this.send({ t: 'hit', target: id, zone: hit.zone, dist: Math.round(hit.distance * 100) / 100 });
    return null;
  }
}

const round = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d;
