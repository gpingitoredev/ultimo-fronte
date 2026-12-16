/**
 * La stanza del server LAN: una sola partita alla volta.
 *
 *   lobby → (qualcuno preme "Avvia") → conto alla rovescia → partita → risultati → lobby
 *
 * In partita il server è autoritativo: applica i comandi dei giocatori nell'ordine in cui
 * arrivano (uno per passo da 1/60 s), fa avanzare bot, proiettili e zona, e manda a tutti
 * gli eventi (spari, colpi, eliminazioni) e 30 istantanee al secondo.
 * I posti liberi vengono riempiti con bot (in tutto 8, 12, 18 o 24 soldati, si sceglie nella sala).
 */
import type { WebSocket } from 'ws';
import {
  claimSupply, villageLoadout, createWeaponState, getWeapon,
  F_ALIVE,
  F_CROUCH,
  F_GROUNDED,
  F_SLIDE,
  FIXED_DT,
  MAX_PLAYERS,
  DEFAULT_MATCH_SIZE,
  DEFAULT_MATCH_LENGTH,
  MATCH_PACE,
  matchSize,
  matchLength,
  type MatchLength,
  Match,
  NavGrid,
  RapierMotor,
  Rng,
  SNAPSHOT_HZ,
  createMovementParams,
  SQUAD_SIZE,
  randomLoadout,
  squadSpawns,
  v3,
  type ClientMsg,
  type Difficulty,
  type LobbyPlayer,
  type MapDef,
  type MatchEvent,
  type NetCmd,
  type NetEvent,
  type NetSoldier,
  type PhysicsWorld,
  type RoomState,
  type ServerMsg,
  type SoldierInit,
  type TeamMode,
} from '@uf/shared';

interface Client {
  id: number;
  ws: WebSocket;
  name: string;
  faction: string;
  loadout: string[];
  /** comandi ricevuti e non ancora applicati */
  queue: NetCmd[];
  /** colpi segnalati, applicati dopo i comandi dello stesso passo */
  claims: { target: number; zone: string; dist: number }[];
  inMatch: boolean;
  /** caricatore che non finisce (modalità nascosta) */
  bottomless: boolean;
}

const FACTIONS = ['us', 'de', 'ru'];
// cognomi comuni di ogni paese: bastano per 24 soldati senza doppioni
const BOT_NAMES: Record<string, string[]> = {
  us: ['Miller', 'Carter', 'Walsh', 'Hayes', 'Brooks', 'Doyle', 'Turner', 'Price', 'Collins', 'Murphy', 'Reed', 'Foster', 'Bennett', 'Sullivan', 'Parker', 'Grant'],
  de: ['Bauer', 'Keller', 'Wolf', 'Brandt', 'Vogel', 'Lang', 'Krause', 'Hahn', 'Fischer', 'Weber', 'Becker', 'Schulz', 'Richter', 'Neumann', 'Braun', 'Zimmer'],
  ru: ['Ivanov', 'Petrov', 'Sokolov', 'Volkov', 'Orlov', 'Morozov', 'Lebedev', 'Kozlov', 'Popov', 'Smirnov', 'Novikov', 'Fedorov', 'Pavlov', 'Egorov', 'Belov', 'Zaitsev'],
};
const COUNTDOWN = 5;
const RESULTS_TIME = 10;
/** comandi applicati al massimo per giocatore e per passo (recupera i ritardi senza "teletrasporti") */
const MAX_CMDS_PER_TICK = 4;

const clean = (s: unknown, max: number, fallback: string) =>
  (typeof s === 'string' ? s.replace(/[<>&"]/g, '').trim().slice(0, max) : '') || fallback;

export class Room {
  private readonly taken = new Set<number>();
  private readonly clients = new Map<number, Client>();
  private nextId = 1;
  state: RoomState = 'lobby';
  private countdown = 0;
  private difficulty: Difficulty = 'veterano';
  private mode: TeamMode = 'solo';
  /** soldati in partita, giocatori più bot */
  private size = DEFAULT_MATCH_SIZE;
  /** durata della partita (quanto dura ogni fase della zona) */
  private length: MatchLength = DEFAULT_MATCH_LENGTH;
  private match: Match | null = null;
  private nav: NavGrid | null = null;
  private resultsLeft = 0;
  private tick = 0;
  private timer: NodeJS.Timeout | null = null;
  private last = 0;
  private acc = 0;

  constructor(
    private readonly map: MapDef,
    private readonly physics: PhysicsWorld,
    private readonly address: string,
  ) {}

  // ------------------------------------------------------------------ connessioni

  join(ws: WebSocket): void {
    if (this.clients.size >= MAX_PLAYERS) {
      ws.close(4000, 'Server pieno');
      return;
    }
    const c: Client = { id: this.nextId++, ws, name: 'Soldato', faction: 'us', loadout: ['assaultrifle_2', 'pistol_1'], queue: [], claims: [], inMatch: false, bottomless: false };
    this.clients.set(c.id, c);
    ws.on('message', (data) => {
      try {
        this.onMessage(c, JSON.parse(String(data)) as ClientMsg);
      } catch {
        /* messaggio non valido: ignorato */
      }
    });
    ws.on('close', () => this.leave(c));
    this.send(c, { t: 'welcome', id: c.id, address: this.address });
    this.broadcastLobby();
    console.log(`[+] giocatore ${c.id} collegato (${this.clients.size} in tutto)`);
  }

  private leave(c: Client): void {
    this.clients.delete(c.id);
    // chi esce durante la partita viene eliminato
    if (this.match && c.inMatch) {
      const s = this.match.get(c.id);
      if (s?.alive) this.match.damage(c.id, 999, -1, 'zona', s.move.pos, 'zona');
    }
    console.log(`[-] ${c.name} (${c.id}) uscito`);
    if (this.clients.size === 0 && this.match) this.endMatch();
    this.broadcastLobby();
  }

  private onMessage(c: Client, m: ClientMsg): void {
    switch (m.t) {
      case 'hello':
        c.name = clean(m.name, 16, `Soldato ${c.id}`);
        c.faction = FACTIONS.includes(m.faction) ? m.faction : 'us';
        if (Array.isArray(m.loadout)) c.loadout = m.loadout.slice(0, 2).map(String);
        this.broadcastLobby();
        break;
      case 'loadout':
        if (Array.isArray(m.loadout) && !c.inMatch) c.loadout = m.loadout.slice(0, 2).map(String);
        break;
      case 'start':
        if (this.state !== 'lobby') return;
        this.difficulty = m.difficulty === 'recluta' || m.difficulty === 'eroe' ? m.difficulty : 'veterano';
        this.mode = m.mode in SQUAD_SIZE ? m.mode : 'solo';
        this.size = matchSize(m.size);
        this.length = matchLength(m.length);
        this.state = 'countdown';
        this.countdown = COUNTDOWN;
        this.ensureLoop();
        this.broadcastLobby();
        break;
      case 'collect': {
        if(this.state!=='playing'||!c.inMatch||!this.match||this.match.winner!==null) return;
        const s=this.match.get(c.id);
        if(!s?.alive||s.move.vault)return;
        const grant=claimSupply(this.map.supplies??[],this.taken,m.id,s.move.pos,s.move.crouching?.95:1.62,
          (a,b)=>this.physics.segmentClear(a,b),s.weapons,s.active,{health:s.health,grenades:s.grenades});
        if(!grant)return;
        if(grant.equip) {
          const def=getWeapon(grant.equip);
          s.active=def.slot==='primaria'?0:1;
          s.weapons[s.active]=createWeaponState(def);
        }
        s.weapons.forEach((w,i)=>w.reserve=grant.reserves[i]!);
        // cassa medica e cassa di granate: le decide il server, il client le vede nell'istantanea
        if(grant.heal) s.health=Math.min(100,s.health+grant.heal);
        if(grant.grenades) s.grenades+=grant.grenades;
        for(const peer of this.clients.values()) if(peer.inMatch)
          this.send(peer,{t:'collected',id:m.id,who:c.id,grant:peer===c?grant:undefined});
        break;
      }
      case 'nade': {
        // granata: la partita controlla che partenza e velocità siano plausibili
        if (this.state !== 'playing' || !c.inMatch || !this.match || !Array.isArray(m.o) || !Array.isArray(m.v)) return;
        const o = { x: Number(m.o[0]), y: Number(m.o[1]), z: Number(m.o[2]) };
        const v = { x: Number(m.v[0]), y: Number(m.v[1]), z: Number(m.v[2]) };
        this.match.throwGrenade(c.id, o, v);
        break;
      }
      case 'cfg': {
        c.bottomless = m.b === true;
        const s = this.match?.get(c.id);
        if (s && c.inMatch) s.bottomless = c.bottomless;
        break;
      }
      case 'hit':
        if (!c.inMatch || c.claims.length > 30) return;
        c.claims.push({ target: Number(m.target), zone: String(m.zone), dist: Number(m.dist) });
        break;
      case 'cmd':
        if (!c.inMatch || !Array.isArray(m.list)) return;
        // al massimo 2 secondi di comandi in coda: oltre si scartano i più vecchi
        c.queue.push(...m.list.slice(0, 120));
        if (c.queue.length > 120) c.queue.splice(0, c.queue.length - 120);
        break;
    }
  }

  // ------------------------------------------------------------------ partita

  private startMatch(): void {
    const seed = Math.floor(Math.random() * 1e9);
    const rng = new Rng(seed);
    const movement = createMovementParams();
    const probe = this.physics.navProbe(this.map.terrain?.seaLevel);
    this.nav ??= new NavGrid(this.map.terrain?.half ?? 40, 2, probe);
    const half = this.map.terrain?.half ?? 40;
    const humans = [...this.clients.values()];
    // squadre: gli umani per primi (stanno insieme), poi i bot; il posto i va nella squadra i / dimensione
    const size = SQUAD_SIZE[this.mode];
    // posti in partita: quelli scelti nella sala, ma mai meno dei giocatori collegati
    const total = Math.max(this.size, humans.length);
    const teams = Array.from({ length: total }, (_, i) => Math.floor(i / size));
    const spawns = squadSpawns(this.nav, teams, rng, { x: 0, z: 0, r: half - 4 }, (a, b) => this.physics.segmentClear(a, b));
    const used = new Set(humans.map((h) => h.name));
    const inits: SoldierInit[] = spawns.map((pos, i) => {
      const yaw = rng.next() * Math.PI * 2;
      const h = humans[i];
      if (h) return { id: h.id, name: h.name, faction: h.faction, bot: null, remote: true, loadout: this.map.supplies ? villageLoadout(h.loadout) : h.loadout, pos, yaw, team: teams[i] };
      // un nome libero di una nazione a caso (se quella li ha finiti, se ne prova un'altra)
      const free = (f: string) => BOT_NAMES[f]!.filter((n) => !used.has(n));
      let faction = rng.pick(FACTIONS);
      if (!free(faction).length) faction = FACTIONS.find((f) => free(f).length) ?? faction;
      const left = free(faction);
      const name = left.length ? rng.pick(left) : `Soldato ${i + 1}`;
      used.add(name);
      return { id: 1000 + i, name, faction, bot: this.difficulty, loadout: this.map.supplies ? villageLoadout([],rng) : randomLoadout(rng, this.difficulty), pos, yaw, team: teams[i] };
    });
    const sea = this.map.terrain?.seaLevel;
    this.match = new Match(
      {
        raycast: (o, d, t) => this.physics.raycast(o, d, t),
        clear: probe.clear,
        nav: this.nav,
        makeMotor: () => new RapierMotor(this.physics, movement),
        movement,
      },
      inits,
      { x: 0, z: -4, r: half * 1.04 },
      seed,
      (x, z) => (this.map.terrain ? this.map.terrain.height(x, z) > (sea ?? -99) + 0.5 : true) && this.nav!.nearestWalkable(x, z, 3) >= 0,
      'br',
      MATCH_PACE[this.length],
    );
    this.taken.clear();
    this.match.hitsByClaim = true;
    const roster = inits.map((i) => ({ id: i.id, name: i.name, faction: i.faction, bot: !!i.bot, team: i.team ?? i.id }));
    for (const h of humans) {
      h.inMatch = true;
      h.queue = [];
      h.claims = [];
      const init = inits.find((i) => i.id === h.id)!;
      this.match.get(h.id)!.bottomless = h.bottomless;
      this.send(h, { t: 'start', seed, roster, spawn: { pos: v3(init.pos), yaw: init.yaw }, loadout: init.loadout });
    }
    this.state = 'playing';
    this.tick = 0;
    console.log(`[partita] ${humans.length} giocatori + ${inits.length - humans.length} bot (${this.difficulty}, ${this.mode})`);
    this.broadcastLobby();
  }

  private endMatch(): void {
    this.match?.dispose();
    this.match = null;
    for (const c of this.clients.values()) c.inMatch = false;
    this.state = 'lobby';
    this.broadcastLobby();
  }

  // ------------------------------------------------------------------ ciclo a 60 Hz

  private ensureLoop(): void {
    if (this.timer) return;
    this.last = performance.now();
    this.acc = 0;
    // setInterval non è preciso: si accumula il tempo vero e si fanno tanti passi quanti servono
    this.timer = setInterval(() => {
      const now = performance.now();
      this.acc += Math.min(0.25, (now - this.last) / 1000);
      this.last = now;
      while (this.acc >= FIXED_DT) {
        this.step(FIXED_DT);
        this.acc -= FIXED_DT;
      }
    }, 4);
  }

  private stopLoop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private step(dt: number): void {
    if (this.state === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      if (Math.ceil(this.countdown) !== before) this.broadcastLobby();
      if (this.countdown <= 0) this.startMatch();
      return;
    }
    if (this.state === 'results') {
      this.resultsLeft -= dt;
      if (this.resultsLeft <= 0) {
        this.endMatch();
        this.stopLoop();
      }
      return;
    }
    const m = this.match;
    if (!m || this.state !== 'playing') return;

    // 1) comandi dei giocatori, nell'ordine
    for (const c of this.clients.values()) {
      if (!c.inMatch) continue;
      const n = Math.min(MAX_CMDS_PER_TICK, c.queue.length);
      for (const cmd of c.queue.splice(0, n)) {
        m.applyCommand(c.id, cmd.s, {
          move: { forward: clamp1(cmd.f), right: clamp1(cmd.r), yaw: num(cmd.y), jump: !!cmd.j, crouch: !!cmd.c, aim: !!cmd.a },
          yaw: num(cmd.y),
          pitch: Math.max(-1.55, Math.min(1.55, num(cmd.p))),
          trigger: !!cmd.t,
          ads: !!cmd.a,
          reload: !!cmd.l,
          slot: cmd.w === 1 ? 1 : 0,
        }, dt);
      }
    }
    // 1b) colpi segnalati (dopo i comandi: lo sparo corrispondente è già stato registrato)
    for (const c of this.clients.values()) {
      // se i suoi comandi sono ancora in coda, lo sparo non è stato registrato: si aspetta
      if (!c.inMatch || !c.claims.length || c.queue.length > 2) continue;
      for (const h of c.claims.splice(0)) m.claimHit(c.id, h.target, h.zone as never, h.dist);
    }
    // 2) bot, proiettili, zona
    m.step(dt);
    // 3) eventi a tutti
    const list = m.events.map(toNet).filter((e): e is NetEvent => !!e);
    m.events.length = 0;
    if (list.length) this.broadcast({ t: 'ev', list });
    if (m.winner !== null && this.state === 'playing') {
      this.state = 'results';
      this.resultsLeft = RESULTS_TIME;
      this.broadcast({ t: 'over', winner: m.winner });
    }
    // 4) istantanee
    this.tick++;
    if (this.tick % Math.round(60 / SNAPSHOT_HZ) === 0) this.snapshot(m);
  }

  private snapshot(m: Match): void {
    const sol: NetSoldier[] = m.soldiers.map((s) => [
      s.id,
      r3(s.move.pos.x), r3(s.move.pos.y), r3(s.move.pos.z),
      r3(s.move.vel.x), r3(s.move.vel.y), r3(s.move.vel.z),
      r3(s.yaw), r3(s.pitch),
      (s.alive ? F_ALIVE : 0) | (s.move.grounded ? F_GROUNDED : 0) | (s.move.crouching ? F_CROUCH : 0) | (s.move.sliding ? F_SLIDE : 0),
      s.weapons[s.active]?.def.id ?? '',
      Math.ceil(Math.max(0, s.health)),
    ]);
    const z = m.zone;
    const zone = {
      c: [r3(z.current.x), r3(z.current.z), r3(z.current.r)] as [number, number, number],
      n: [r3(z.next.x), r3(z.next.z), r3(z.next.r)] as [number, number, number],
      stage: z.stage,
      left: r3(z.timeLeft),
      dps: z.dps,
    };
    const alive = m.alive.length;
    for (const c of this.clients.values()) {
      if (!c.inMatch) continue;
      const s = m.get(c.id);
      const w = s?.weapons[s.active];
      this.send(c, {
        t: 'snap',
        time: r3(m.time),
        ack: s?.lastSeq ?? -1,
        me: s ? { move: s.move, health: Math.max(0, s.health), active: s.active, ammo: w?.ammo ?? 0, reserve: w?.reserve ?? 0, kills: s.kills, grenades: s.grenades } : null,
        sol,
        zone,
        alive,
      });
    }
  }

  // ------------------------------------------------------------------ invio

  private lobbyPlayers(): LobbyPlayer[] {
    return [...this.clients.values()].map((c) => ({ id: c.id, name: c.name, faction: c.faction, playing: c.inMatch }));
  }

  private broadcastLobby(): void {
    this.broadcast({ t: 'lobby', state: this.state, players: this.lobbyPlayers(), countdown: Math.max(0, Math.ceil(this.countdown)), difficulty: this.difficulty, mode: this.mode, size: this.size, length: this.length });
  }

  private send(c: Client, m: ServerMsg): void {
    if (c.ws.readyState === 1) c.ws.send(JSON.stringify(m));
  }

  private broadcast(m: ServerMsg): void {
    const data = JSON.stringify(m);
    for (const c of this.clients.values()) if (c.ws.readyState === 1) c.ws.send(data);
  }
}

function toNet(e: MatchEvent): NetEvent | null {
  switch (e.type) {
    case 'shot':
      return { e: 'shot', s: e.shooter, w: e.def.id, o: v3(e.origin), d: e.bullets.map((b) => v3({ x: b.vel.x / b.def.bulletSpeed, y: b.vel.y / b.def.bulletSpeed, z: b.vel.z / b.def.bulletSpeed })), tr: e.bullets[0]?.tracer ?? false };
    case 'impact':
      return { e: 'impact', p: v3(e.point), n: v3(e.normal), su: e.surface, o: e.bullet.owner };
    case 'hit':
      return { e: 'hit', v: e.victim, a: e.attacker, dmg: Math.round(e.damage * 10) / 10, z: e.zone, p: v3(e.point), k: e.killed, f: v3(e.from) };
    case 'kill':
      return { e: 'kill', v: e.victim, a: e.attacker, w: e.weapon, h: e.head, pl: e.place };
    case 'reload':
      return { e: 'reload', s: e.soldier };
    case 'end':
      return { e: 'end', w: e.winner, tm: e.team };
    case 'grenade':
      return { e: 'nade', i: e.id, s: e.owner, p: v3(e.pos), v: v3(e.vel) };
    case 'blast':
      return { e: 'blast', i: e.id, s: e.owner, p: v3(e.pos) };
    case 'down':
    case 'revive':
      return null; // solo nella campagna, che non passa dalla rete
  }
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const clamp1 = (v: unknown) => Math.max(-1, Math.min(1, num(v)));
