/**
 * La campagna nel client: mette insieme la regia (@uf/shared), la partita (Battle), le voci e
 * l'interfaccia della missione, e salva i checkpoint nel browser.
 *
 * Il ciclo di gioco sta in main.ts, che chiama `step` a passo fisso e `frame` a ogni fotogramma.
 */
import './game.css';
import * as THREE from 'three';
import {
  Battery, Director, Squad, emptySave, parseSave, withCheckpoint, withCompleted,
  type CampaignSave, type Checkpoint, type Difficulty, type BotBrain, type CoverSpot, type DirectorEvent, type EnemyDef, type GunnerBrain, type MatePost, type Mission, type Vec3,
} from '@uf/shared';
import { asset } from '../asset';
import { PLAYER_ID, type Battle } from '../game/battle';
import type { WeaponController } from '../weapons/controller';
import copione from './copione.json';
import { advise } from './advice';
import { Closing, Landing, type Scene, type Stagecraft } from './scenes';
import { tr } from '../i18n';

const KEY = 'uf.campagna';
const LINES = new Map(copione.map((b) => [b.id, b]));
const NAMES: Record<string, string> = { brandt: 'Brandt', ferrara: 'Ferrara', carter: 'Carter', whitlock: 'Whitlock', doyle: 'Doyle', tom: 'Tom', capitano: tr('Capitano Marsh') };

/** numeri dei soldati che non sono né squadra né nemici */
const EXTRA = 50, WOUNDED = 60, FALLEN = 70;

export interface Placement {
  pos: Vec3;
  yaw: number;
}

export interface CampaignHost {
  battle: Battle;
  weapons: WeaponController;
  audio: { sfxVolume: number };
  difficulty(): Difficulty;
  playerName(): string;
  groundHeight(x: number, z: number): number;
  stage: Stagecraft;
  /** chiude il varco nel muro; ritorna la funzione che lo riapre (null se la mappa non ne ha) */
  closeGate(): (() => void) | null;
  /** punto in cui salta lo sbarramento */
  gateAt(): Vec3;
  /** ${tr('Spazio')} tenuto premuto: si salta la scena */
  skipping(): boolean;
  /** punto del mondo al centro dello schermo */
  lookedAt(): { x: number; z: number } | null;
  /** rimette in mano le armi date, cariche, e azzera i rifornimenti della mappa */
  equip(ids: string[]): void;
  /** sposta chi gioca all'inizio di un tratto */
  place(p: Placement): void;
  /** missione finita: si libera il mouse */
  finished(): void;
}

export class CampaignGame {
  private readonly el = document.createElement('div');
  private readonly voice = new Audio();
  private director: Director | null = null;
  private mission: Mission | null = null;
  private save: CampaignSave;
  /** punto da cui si riparte cadendo (null = inizio della missione) */
  private from: Checkpoint | null = null;
  private readonly groups = new Map<string, number[]>();
  private arriving: { def: EnemyDef; left: number }[] = [];
  private queue: string[] = [];
  private lineLeft = 0;
  private toastLeft = 0;
  private restartIn = -1;
  /** cambia a ogni partenza: i caricamenti lenti di una partita abbandonata non contano più */
  private run = 0;
  kills = 0;
  time = 0;
  private squad: Squad | null = null;
  private battery: Battery | null = null;
  private guns: { id: number; brain: GunnerBrain }[] = [];
  /** cadute di seguito nello stesso tratto: dopo tre, le mitragliatrici rallentano */
  private falls = { stage: -1, count: 0 };
  /** tratto in cui l'infermiere ha già rialzato chi gioca */
  private saved = -1;
  private wasDown = false;
  private hadAim = false;
  private tipIn = 0;
  private scene: Scene | null = null;
  private sceneDone: () => void = () => undefined;
  private skip = 0;
  /** riapre il varco (null = già aperto) */
  private openGate: (() => void) | null = null;
  private used = false;
  /** la caduta decisa dalla storia: a che punto è */
  private loss: { phase: 'wait' | 'count' | 'burst' | 'after'; t: number; shots: number } | null = null;
  private extras: { brain: BotBrain; path: [number, number][]; wait: number; id: number }[] = [];
  private ending = false;
  private covers: readonly CoverSpot[] = [];
  /** riparo consigliato in questo momento */
  private refuge: CoverSpot | null = null;
  private exposed = false;
  private lookIn = 0;
  private adviceFor = 0;
  private readonly gunMarks = new Map<number, HTMLElement>();

  constructor(parent: HTMLElement, private readonly host: CampaignHost) {
    this.el.className = 'cg';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="cg-goal" role="status"><small>${tr('Obiettivo')}</small><b></b><span></span><i><u></u></i></div>
      <div class="cg-guns"></div>
      <div class="cg-mark cover"><i></i><span></span></div>
      <div class="cg-mark goal"><i></i><span></span></div>
      <div class="cg-advice" role="status"><small>${tr('Cosa fare')}</small><p></p></div>
      <div class="cg-under"><i></i><i></i><i></i><i></i><i></i></div>
      <div class="cg-black"></div>
      <p class="cg-caption"></p>
      <div class="cg-skip"><i class="kbd">${tr('Spazio')}</i><span>${tr('tieni premuto per saltare')}</span><u></u></div>
      <div class="cg-toast" role="status"></div>
      <div class="cg-order"><i class="kbd">F</i><span></span></div>
      <div class="cg-down" role="status"><b>${tr('Sei a terra')}</b><span>${tr('Whitlock sta arrivando, non muoverti')}</span></div>
      <div class="cg-line" aria-live="polite"><small></small><p></p></div>
      <div class="cg-fall"><b>${tr('Sei caduto')}</b><span>${tr('Si riparte dal checkpoint')}</span></div>
      <div class="cg-end"><small>${tr('Missione compiuta')}</small><b></b>
        <div><span><b class="cg-k"></b><em>${tr('eliminati')}</em></span><span><b class="cg-t"></b><em>${tr('tempo')}</em></span></div>
        <button class="cg-menu">${tr('Torna al menu')}</button></div>`;
    parent.appendChild(this.el);
    this.save = this.load();
  }

  private q<T extends HTMLElement = HTMLElement>(s: string): T {
    return this.el.querySelector(s) as T;
  }

  // ------------------------------------------------------------ salvataggio

  private load(): CampaignSave {
    try {
      return parseSave(localStorage.getItem(KEY));
    } catch {
      return emptySave(); // navigazione privata: si gioca senza salvare
    }
  }

  private store(s: CampaignSave): void {
    this.save = s;
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      console.warn('Salvataggio non riuscito');
    }
  }

  checkpointFor(m: Mission): (Checkpoint & { name: string }) | null {
    const c = this.save.checkpoint;
    if (c?.mission !== m.id) return null;
    // i salvataggi vecchi hanno solo il numero del tratto: se la missione è cambiata potrebbe essere un altro
    const index = m.stages.findIndex((s) => s.id === c.id), stage = m.stages[index];
    return stage?.checkpoint ? { ...c, stage: index, name: tr(stage.checkpoint) } : null;
  }

  completed(m: Mission): { kills: number; time: number } | null {
    return this.save.completed[m.id] ?? null;
  }

  // ------------------------------------------------------------ partita

  get active(): boolean {
    return this.director !== null;
  }

  onMenu(fn: () => void): void {
    this.q<HTMLButtonElement>('.cg-menu').onclick = fn;
  }

  /** Comincia una missione dall'inizio o dall'ultimo checkpoint. */
  async start(mission: Mission, resume: boolean): Promise<boolean> {
    this.mission = mission;
    this.from = resume ? this.checkpointFor(mission) : null;
    if (!resume && this.save.checkpoint?.mission === mission.id) this.store({ ...this.save, checkpoint: null });
    return this.begin(true);
  }

  private async begin(first = false): Promise<boolean> {
    const { battle, weapons } = this.host;
    const m = this.mission!, from = this.from, run = ++this.run;
    this.director = null;
    this.leaveScene();
    this.openGate?.();
    this.openGate = null;
    this.loss = null;
    this.ending = false;
    this.groups.clear();
    this.arriving = [];
    this.silence();
    this.restartIn = -1;
    this.kills = from?.kills ?? 0;
    this.time = from?.time ?? 0;
    const stage = m.stages[from?.stage ?? 0]!;
    this.host.equip(from ? from.weapons.map((w) => w.id) : m.loadout);
    from?.weapons.forEach((w, i) => {
      const s = weapons.slots[i]!;
      s.ammo = Math.min(w.ammo, s.def.magazine);
      // mai ripartire a secco: con due caricatori si può sempre andare avanti
      s.reserve = Math.min(s.def.reserve, Math.max(w.reserve, s.def.magazine * 2));
    });
    const place = await battle.startMission({ name: this.host.playerName(), loadout: weapons.ids, start: stage.start });
    if (run !== this.run) return false;
    this.host.place(place);
    this.el.hidden = false;
    this.el.className = 'cg';
    this.enlist(m, stage.start, from?.stage ?? 0);
    const index = from?.stage ?? 0, d = new Director(m, index);
    this.director = d;
    if (m.blast && m.stages.findIndex((s) => s.id === m.blast) > index) this.openGate = this.host.closeGate();
    const go = () => this.handle(d.begin());
    // lo sbarco si vede una volta: chi cade in acqua riparte subito dall'acqua
    if (first && !from && m.landing) {
      const crew = [...(m.squad ?? []).map((x) => x.id), ...this.extras.map((x) => x.id)];
      const seats = crew.map((id) => ({ id, pos: { ...battle.match!.get(id)!.move.pos } }));
      this.play(new Landing(this.host.stage, crew, m.landing.lines, place.pos), () => {
        for (const s of seats) battle.pose(s.id, s.pos, stage.start.yaw);
        battle.showPoses();
        go();
      });
    } else go();
    return true;
  }

  // ------------------------------------------------------------ scene

  private play(scene: Scene, done: () => void): void {
    this.scene = scene;
    this.sceneDone = done;
    this.skip = 0;
    this.host.battle.showNames(false);
    this.el.classList.add('scene');
  }

  private leaveScene(): void {
    if (this.scene) this.host.battle.showNames(true);
    this.scene?.end();
    this.scene = null;
    this.el.classList.remove('scene');
  }

  /** Una scena è in corso: la partita è ferma e chi gioca non si muove. */
  get inScene(): boolean {
    return this.scene !== null;
  }

  /** con le lettere torna la musica della sala d'attesa */
  get music(): boolean {
    return this.scene instanceof Closing || this.el.classList.contains('ended');
  }

  /** Un passo della scena, al posto di quello della partita. */
  sceneStep(dt: number): void {
    const s = this.scene;
    if (!s) return;
    this.skip = this.host.skipping() ? this.skip + dt : 0;
    const over = s.step(dt, !this.queue.length && !this.talking) || this.skip > 0.9;
    this.say(s.lines.splice(0));
    if (!over) return;
    if (this.skip > 0.9) this.silence();
    this.leaveScene();
    this.sceneDone();
  }

  /** La scena mette la telecamera dove vuole. */
  direct(camera: THREE.PerspectiveCamera): void {
    this.scene?.camera(camera);
  }

  /** Compagni attorno a chi gioca, mitragliatrici al loro posto. */
  private enlist(m: Mission, start: { x: number; z: number; yaw: number }, index: number): void {
    const b = this.host.battle;
    this.squad = null;
    this.guns = [];
    this.wasDown = this.hadAim = false;
    this.saved = -1;
    // le postazioni prese nei tratti già superati restano vuote
    const taken = new Set(m.stages.slice(0, index).map((s) => (s.goal.type === 'eliminate' ? s.goal.group : '')));
    const ease = this.falls.stage === index && this.falls.count >= 3 ? 1.5 : 1;
    const battery = new Battery(this.host.difficulty(), PLAYER_ID, m.ghosts ?? [], ease);
    this.battery = battery;
    this.adviceFor = 9; // il primo consiglio compare subito
    this.covers = b.covers(m.guns ?? []);
    this.refuge = null;
    this.gunMarks.clear();
    this.q('.cg-guns').replaceChildren();
    for (const g of m.guns ?? []) {
      if (taken.has(g.group)) continue;
      const gun = b.addGun(g, battery);
      this.guns.push(gun);
      this.groups.set(g.group, [...(this.groups.get(g.group) ?? []), gun.id]);
    }
    // chi è già caduto, il ferito di Whitlock, e gli altri della compagnia che attraversano con noi
    m.fallen?.forEach((f, i) => b.addFallen(FALLEN + i, f));
    const carry = m.stages.findIndex((s) => s.goal.type === 'carry'), goal = m.stages[carry]?.goal;
    if (goal?.type === 'carry') b.addFallen(WOUNDED, { ...(index > carry ? goal.to : goal.from), yaw: 0.4 }, true);
    this.extras = index > 1 ? [] : (m.extras ?? []).map((x, i) => {
      const id = EXTRA + i;
      return { id, brain: b.addExtra(id, { x: x.x, z: x.z, yaw: start.yaw }, ['uf_vire', 'uf_orne']), path: [...x.path], wait: x.wait };
    });
    if (!m.squad) return;
    const lost = m.loss && m.stages.findIndex((s) => s.id === m.loss!.stage) < index ? m.loss.mate : -1;
    this.squad = new Squad(b.match!, b.grid, this.covers, PLAYER_ID);
    const sn = Math.sin(start.yaw), cs = Math.cos(start.yaw);
    m.squad.forEach((d, i) => {
      // due file dietro e ai lati
      const side = (i % 2 ? 1 : -1) * (2 + Math.floor(i / 2) * 1.7), back = 1.5 + (i % 3);
      if (d.id === lost) return;
      const brain = b.addMate(d, { x: start.x + cs * side + sn * back, z: start.z - sn * side + cs * back, yaw: start.yaw });
      this.squad!.add(d.id, brain, d.medic);
    });
  }

  /** Tasto F: «avanti lì» sul punto guardato, oppure «con me». */
  command(): void {
    const s = this.squad;
    if (!s || !this.director || this.director.done) return;
    const at = s.order.type === 'follow' ? this.host.lookedAt() : null;
    s.order = at ? { type: 'go', x: at.x, z: at.z } : { type: 'follow' };
    this.toast(at ? tr('Squadra · avanti lì') : tr('Squadra · con me'));
  }

  get mates(): { x: number; z: number; name: string }[] {
    const m = this.host.battle.match;
    return (this.mission?.squad ?? []).flatMap((d) => {
      const s = m?.get(d.id);
      return s?.alive ? [{ x: s.move.pos.x, z: s.move.pos.z, name: d.name }] : [];
    });
  }

  /** Feriti, ordini e avvisi della squadra: un passo. */
  private team(dt: number, pos: { x: number; z: number }): void {
    const m = this.host.battle.match!, me = m.get(PLAYER_ID)!, d = this.director!;
    // una volta per tratto, se l'infermiere è vicino, chi gioca viene rialzato invece di morire
    me.sturdy = this.saved !== d.index && !!this.squad?.medicNear(pos, 45);
    if (me.down !== this.wasDown) {
      this.wasDown = me.down;
      this.el.classList.toggle('down', me.down);
      if (!me.down) this.saved = d.index;
    }
    if (me.down && me.downFor > 11) m.bleedOut(PLAYER_ID);
    const enemies = m.soldiers.filter((s) => s.team === 2);
    const danger = enemies.some((s) => s.firedAt > m.time - 4);
    const g = d.stage.goal;
    const area = d.target;
    const prey = g.type === 'eliminate' ? enemies.find((s) => s.alive && this.groups.get(g.group)?.includes(s.id))?.move.pos : area;
    this.squad?.step(dt, prey ?? null, danger);
    // quando chi ti puntava si ferma a ricaricare, Brandt lo dice
    const aimed = this.guns.some((k) => k.brain.target === PLAYER_ID && k.brain.phase === 'beat');
    this.tipIn -= dt;
    if (this.hadAim && !aimed && this.tipIn <= 0 && this.squad && !me.down && pos.z < -8) {
      this.tipIn = 17;
      if (!this.queue.length) this.say(['m1_10']);
    }
    this.hadAim = aimed;
    for (const k of this.guns.filter((x) => !m.get(x.id)?.alive)) {
      this.guns = this.guns.filter((x) => x !== k);
      this.gunMarks.get(k.id)?.remove();
      this.toast(tr('Mitragliatrice eliminata'));
    }
  }

  /** Siamo allo scoperto? Qual è il riparo migliore? Si guarda qualche volta al secondo. */
  private survey(dt: number, pos: Vec3): void {
    this.lookIn -= dt;
    if (this.lookIn > 0) return;
    this.lookIn = 0.2;
    const b = this.host.battle, m = b.match!, me = m.get(PLAYER_ID)!;
    const chest = { x: pos.x, y: pos.y + (me.move.crouching ? 0.7 : 1.15), z: pos.z };
    this.exposed = this.guns.some((g) => {
      const s = m.get(g.id);
      return !!s?.alive && b.inSight(m.eye(s), chest);
    });
    const goal = this.director!.target;
    const dist = (c: { x: number; z: number }) => Math.hypot(c.x - pos.x, c.z - pos.z);
    const left = (c: { x: number; z: number }) => (goal ? Math.hypot(goal.x - c.x, goal.z - c.z) : 0);
    const hunted = this.exposed && this.threat() !== 'no';
    const here = left(pos);
    // se ci mirano, il più vicino; altrimenti il prossimo andando avanti
    const worth = (c: CoverSpot) => dist(c) + (hunted ? Math.max(0, left(c) - here) * 0.5 : Math.max(0, left(c) - here + 5) * 4);
    let best: CoverSpot | null = null, w = 34;
    for (const c of this.covers) {
      const k = worth(c) - (c === this.refuge && dist(c) > 1.2 ? 4 : 0); // non cambia idea a ogni passo
      if (dist(c) < 30 && k < w) { w = k; best = c; }
    }
    this.refuge = best;
  }

  /** Qualche postazione ci ha nel mirino? */
  private threat(): 'no' | 'warn' | 'beat' {
    const on = this.guns.filter((g) => g.brain.target === PLAYER_ID && g.brain.phase !== 'rest' && this.host.battle.match?.get(g.id)?.alive);
    return on.some((g) => g.brain.phase === 'beat') ? 'beat' : on.length ? 'warn' : 'no';
  }

  private showAdvice(dt: number): void {
    const me = this.host.battle.player, d = this.director!, w = this.host.weapons.current;
    if (!me) return;
    const near = this.covers.reduce((k, c) => Math.min(k, Math.hypot(c.x - me.move.pos.x, c.z - me.move.pos.z)), Infinity);
    const a = advise({
      health: me.health, exposed: this.exposed, aimed: this.threat(), crouching: me.move.crouching, cover: near,
      ammo: w.ammo, magazine: w.def.magazine, reserve: w.reserve, reloading: w.reloading > 0, carrying: d.carrying,
      inRange: this.guns.some((g) => { const p = this.host.battle.match!.get(g.id)!.move.pos; return g.brain.target === PLAYER_ID && Math.hypot(p.x - me.move.pos.x, p.z - me.move.pos.z) < 135; }),
      stage: d.stage.tip ?? '',
    });
    const box = this.q('.cg-advice'), p = box.lastElementChild!;
    this.adviceFor += dt;
    // una frase resta abbastanza da leggerla; solo quelle urgenti passano avanti
    if (p.textContent === a.text || (this.adviceFor < 1.8 && !(a.urgent && !box.classList.contains('urgent')))) return;
    this.adviceFor = 0;
    p.textContent = a.text;
    box.classList.toggle('urgent', a.urgent);
    box.hidden = a.text === '';
  }

  /** Segni rossi sulle postazioni che sparano: più forti su quella che ha scelto noi. */
  private showGuns(camera: THREE.PerspectiveCamera): void {
    const m = this.host.battle.match!;
    for (const g of this.guns) {
      let el = this.gunMarks.get(g.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'cg-mark gun';
        el.innerHTML = '<i></i><span></span>';
        this.q('.cg-guns').append(el);
        this.gunMarks.set(g.id, el);
      }
      const s = m.get(g.id), mine = g.brain.target === PLAYER_ID && g.brain.phase !== 'rest';
      const wanted = this.director!.stage.goal;
      const show = !!s?.alive && (mine || s.firedAt > m.time - 5 || (wanted.type === 'eliminate' && this.groups.get(wanted.group)?.includes(g.id)));
      this.mark(el, show ? { x: s!.move.pos.x, y: s!.move.pos.y + 2.4, z: s!.move.pos.z } : null, camera);
      el.classList.toggle('on-me', mine);
    }
  }

  /** Gli altri della compagnia: da un riparo all'altro, finché ci riescono. */
  private company(dt: number): void {
    const m = this.host.battle.match!;
    for (const x of this.extras) {
      const s = m.get(x.id);
      if (!s?.alive || !x.path.length) continue;
      const post = x.brain.post;
      if (post && Math.hypot(post.x - s.move.pos.x, post.z - s.move.pos.z) > 2) continue;
      x.wait -= dt;
      if (x.wait > 0) continue;
      const [px, pz] = x.path.shift()!;
      x.brain.post = { x: px, z: pz, yaw: Math.PI, crouch: true };
      x.wait = 5 + Math.random() * 6;
    }
  }

  /** Tasto E. */
  use(): void {
    this.used = true;
  }

  /** Sta trascinando il ferito: cammina piano e non spara. */
  get carrying(): boolean {
    return this.director?.carrying ?? false;
  }

  /** Il ferito segue chi lo porta. */
  private drag(pos: { x: number; z: number }, yaw: number): void {
    const x = pos.x - Math.sin(yaw) * 1.15, z = pos.z - Math.cos(yaw) * 1.15;
    this.host.battle.pose(WOUNDED, { x, y: this.host.groundHeight(x, z) + 0.02, z }, yaw + Math.PI);
  }

  /** Colpi verso il bordo: chi spara dalle postazioni abbassa la testa. */
  fired(camera: THREE.Camera): void {
    const d = this.director, m = this.host.battle.match;
    if (!d || !m || this.scene || d.stage.goal.type === 'reach') return;
    const dir = camera.getWorldDirection(new THREE.Vector3()), to = new THREE.Vector3();
    for (const g of this.guns) {
      const s = m.get(g.id);
      if (!s?.alive) continue;
      to.set(s.move.pos.x, s.move.pos.y + 1.2, s.move.pos.z).sub(camera.position).normalize();
      if (dir.angleTo(to) < 0.06) g.brain.suppress(2.5);
    }
  }

  /** La caduta di un compagno, un passo: aspetta, conta, la raffica, poi gli altri. */
  private fallOf(dt: number): void {
    const L = this.loss, def = this.mission?.loss, m = this.host.battle.match!;
    if (!L || !def) return;
    const s = m.get(def.mate);
    if (!s) return;
    L.t += dt;
    const silent = !this.queue.length && !this.talking;
    if (L.phase === 'wait') {
      const there = Math.hypot(s.move.pos.x - def.from.x, s.move.pos.z - def.from.z) < 3;
      if (!((there && silent) || L.t > 9)) return;
      this.squad?.pins.set(def.mate, def.to);
      this.say([def.line]);
      this.loss = { phase: 'count', t: 0, shots: 0 };
    } else if (L.phase === 'count') {
      if (L.t < 1 || !silent) return;
      this.loss = { phase: 'burst', t: 0, shots: 0 };
    } else if (L.phase === 'burst') {
      const gun = [...(this.groups.get(def.gun) ?? []), ...this.guns.map((g) => g.id)].find((id) => m.get(id)?.alive);
      while (L.shots < Math.min(10, L.t / 0.075)) {
        if (gun !== undefined) this.host.battle.burst(gun, s.move.pos, L.shots < 3 ? 2.5 : 0.8);
        if (++L.shots === 6) {
          s.sturdy = s.down = false;
          s.armor = 1;
          m.damage(s.id, 999, gun ?? -1, 'torso', { x: s.move.pos.x, y: s.move.pos.y + 1.1, z: s.move.pos.z });
        }
      }
      if (L.t > 2.2) {
        this.say(def.after);
        this.loss = null;
      }
    }
  }

  stop(): void {
    this.leaveScene();
    this.openGate?.();
    this.openGate = null;
    this.run++;
    this.director = null;
    this.restartIn = -1;
    this.silence();
    this.el.hidden = true;
  }

  /** Chi gioca è caduto: tra poco si riparte. */
  fallen(): void {
    if (!this.director || this.director.done || this.restartIn >= 0) return;
    this.silence();
    this.falls = { stage: this.from?.stage ?? 0, count: this.falls.stage === (this.from?.stage ?? 0) ? this.falls.count + 1 : 1 };
    this.el.classList.remove('down');
    this.el.classList.add('fallen');
    this.restartIn = 2.6;
  }

  private alive(group: string): number {
    const m = this.host.battle.match;
    const here = (this.groups.get(group) ?? []).filter((id) => m?.get(id)?.alive).length;
    return here + this.arriving.filter((a) => a.def.group === group).length;
  }

  /** Un passo di simulazione (dopo quello della partita). */
  step(dt: number, pos: Vec3, yaw: number): void {
    const d = this.director;
    if (!d) return;
    if (this.restartIn >= 0) {
      this.restartIn -= dt;
      if (this.restartIn < 0) void this.begin();
      return;
    }
    if (d.done) {
      // finite le ultime battute si passa alla lettera
      if (!this.ending || this.queue.length || this.talking) return;
      this.ending = false;
      const c = this.mission!.closing;
      if (c) this.play(new Closing(c), () => this.finish());
      else this.finish();
      return;
    }
    this.time += dt;
    this.team(dt, pos);
    this.survey(dt, pos);
    this.company(dt);
    this.fallOf(dt);
    if (d.carrying) this.drag(pos, yaw);
    for (const a of this.arriving) a.left -= dt;
    for (const a of this.arriving.filter((x) => x.left <= 0)) this.enemy(a.def);
    this.arriving = this.arriving.filter((a) => a.left > 0);
    const me = this.host.battle.player;
    this.handle(d.step(dt, { pos, alive: (g) => this.alive(g), use: this.used && !me?.down }));
    this.used = false;
  }

  private finish(): void {
    this.el.classList.add('ended');
    this.host.finished();
  }

  /** Salta lo sbarramento. */
  private explode(): void {
    const { fx, sfx, shake } = this.host.stage, at = this.host.gateAt();
    this.openGate?.();
    this.openGate = null;
    for (const [dx, size] of [[0, 1.5], [-1.4, 0.9], [1.5, 0.9]] as const) fx.blast(new THREE.Vector3(at.x + dx, at.y, at.z), size, 0x6d6152);
    sfx.blast(at, 1);
    shake(1);
  }

  private enemy(def: EnemyDef): void {
    const id = this.host.battle.addEnemy(def, this.host.difficulty());
    this.groups.set(def.group, [...(this.groups.get(def.group) ?? []), id]);
  }

  private handle(events: DirectorEvent[]): void {
    for (const e of events) {
      if (e.type === 'checkpoint') {
        this.from = {
          mission: this.mission!.id,
          stage: e.index,
          id: this.mission!.stages[e.index]!.id,
          difficulty: this.host.difficulty(),
          weapons: this.host.weapons.slots.map((s) => ({ id: s.def.id, ammo: s.ammo, reserve: s.reserve })),
          kills: this.kills,
          time: Math.round(this.time),
        };
        this.store(withCheckpoint(this.save, this.from));
        this.toast(`Checkpoint · ${tr(e.name)}`);
      } else if (e.type === 'stage') {
        for (const def of e.stage.enemies ?? []) {
          if (def.delay) this.arriving.push({ def, left: def.delay });
          else this.enemy(def);
        }
        this.q('.cg-goal b').textContent = tr(e.stage.objective);
        if (this.openGate && e.stage.id === this.mission!.blast) this.explode();
        if (e.stage.id === this.mission!.loss?.stage) this.loss = { phase: 'wait', t: 0, shots: 0 };
        // sotto il muro si è quasi al coperto: ci spara una postazione alla volta
        if (this.battery) this.battery.limit = e.stage.limitZ === undefined ? Infinity : 1;
        if (this.squad) {
          this.squad.limitZ = e.stage.limitZ ?? Infinity;
          this.squad.pins.clear();
          const L = this.mission!.loss;
          if (this.loss && L) this.squad.pins.set(L.mate, L.from);
        }
        this.post(e.stage.posts);
        this.say(e.stage.lines ?? []);
      } else if (e.type === 'cue') {
        this.say(e.cue.lines ?? []);
        this.post(e.cue.posts);
      } else {
        const r = { kills: this.kills, time: Math.round(this.time) };
        this.store(withCompleted(this.save, this.mission!.id, r));
        this.from = null;
        this.say(this.mission!.outro ?? []);
        this.q('.cg-end > b').textContent = tr(this.mission!.title);
        this.q('.cg-k').textContent = String(r.kills);
        this.q('.cg-t').textContent = `${Math.floor(r.time / 60)}:${String(r.time % 60).padStart(2, '0')}`;
        this.ending = true;
      }
    }
  }

  private post(list: readonly MatePost[] = []): void {
    for (const p of list) this.squad?.pins.set(p.id, { x: p.x, z: p.z });
  }

  // ------------------------------------------------------------ voci e interfaccia

  private toast(text: string): void {
    this.q('.cg-toast').textContent = text;
    this.toastLeft = 3;
  }

  private say(ids: string[]): void {
    this.queue.push(...ids.filter((id) => LINES.has(id)));
  }

  private silence(): void {
    this.queue = [];
    this.lineLeft = 0;
    this.voice.pause();
  }

  /** Qualcuno sta parlando (o si sta ancora leggendo il sottotitolo). */
  private get talking(): boolean {
    return this.lineLeft > 0 || (!this.voice.paused && !this.voice.ended);
  }

  private speak(dt: number): void {
    this.lineLeft -= dt;
    if (this.talking) return;
    const id = this.queue.shift();
    this.q('.cg-line').classList.toggle('on', id !== undefined);
    if (!id) return;
    const line = LINES.get(id)!;
    this.q('.cg-line small').textContent = NAMES[line.chi] ?? line.chi;
    this.q('.cg-line p').textContent = tr(line.testo);
    this.lineLeft = 1 + tr(line.testo).length / 16;
    this.voice.src = asset(`voce/${id}.mp3`);
    this.voice.volume = Math.min(1, this.host.audio.sfxVolume * 1.2);
    void this.voice.play().catch(() => undefined);
  }

  /** In pausa la voce si ferma con il gioco. */
  pause(on: boolean): void {
    if (on) this.voice.pause();
    else if (this.lineLeft > 0 && this.voice.currentTime > 0 && !this.voice.ended) void this.voice.play().catch(() => undefined);
    this.el.classList.toggle('paused', on);
  }

  frame(dt: number, camera: THREE.PerspectiveCamera): void {
    const d = this.director;
    if (!d || this.el.hidden) return;
    this.speak(dt);
    const s = this.scene;
    if (s) {
      this.q('.cg-black').style.opacity = String(s.black);
      this.q('.cg-under').style.opacity = String(s.under);
      const cap = this.q('.cg-caption');
      if (cap.textContent !== s.caption) cap.textContent = s.caption;
      cap.classList.toggle('on', s.caption !== '' && s.black < 0.5);
      this.q('.cg-skip u').style.transform = `scaleX(${Math.min(1, this.skip / 0.9)})`;
    }
    this.toastLeft -= dt;
    this.q('.cg-toast').classList.toggle('on', this.toastLeft > 0);
    if (d.done || s) return;
    this.showAdvice(dt);
    this.showGuns(camera);
    const order = this.q('.cg-order');
    order.hidden = !this.squad;
    const said = this.squad?.order.type === 'go' ? tr('Squadra: con me') : tr('Squadra: avanti lì');
    if (order.lastElementChild!.textContent !== said) order.lastElementChild!.textContent = said;

    const g = d.stage.goal;
    const bar = this.q('.cg-goal > i');
    bar.hidden = g.type !== 'hold';
    let detail = '';
    let at: { x: number; y: number; z: number } | null = null;
    if (g.type === 'eliminate') {
      const n = this.alive(g.group);
      detail = n === 1 ? tr('ne resta uno') : tr('ne restano {n}', { n });
      // l'ultimo si segna sulla mappa, altrimenti cercarlo annoia
      const last = n === 1 ? this.groups.get(g.group)?.map((id) => this.host.battle.match?.get(id)).find((s) => s?.alive) : undefined;
      if (last) at = { x: last.move.pos.x, y: last.move.pos.y + 2.1, z: last.move.pos.z };
    } else {
      const a = d.target!;
      const dist = Math.max(0, Math.hypot(camera.position.x - a.x, camera.position.z - a.z) - a.r);
      at = dist > 0 ? { x: a.x, y: this.host.groundHeight(a.x, a.z) + 1.7, z: a.z } : null;
      if (g.type === 'hold') {
        const left = Math.ceil(g.seconds - d.held);
        detail = dist > 0 ? tr('torna in posizione') : tr('ancora {n} s', { n: left });
        this.q('.cg-goal u').style.transform = `scaleX(${Math.min(1, d.held / g.seconds)})`;
      } else if (g.type === 'carry' && !d.carrying && dist <= 0) detail = tr('premi E per prenderlo per le spalle');
      else detail = `${Math.ceil(dist)} m`;
    }
    const span = this.q('.cg-goal > span');
    if (span.textContent !== detail) span.textContent = detail;
    this.mark(this.q('.cg-mark.goal'), at, camera);
    const r = g.type === 'eliminate' || d.carrying || !this.exposed ? null : this.refuge;
    this.mark(this.q('.cg-mark.cover'), r ? { x: r.x, y: this.host.groundHeight(r.x, r.z) + 0.9, z: r.z } : null, camera);
  }

  /** Segnaposto sul punto da raggiungere; se è fuori dallo schermo resta sul bordo. */
  private mark(el: HTMLElement, at: { x: number; y: number; z: number } | null, camera: THREE.PerspectiveCamera): void {
    el.hidden = !at;
    if (!at) return;
    const p = new THREE.Vector3(at.x, at.y, at.z);
    const dist = p.distanceTo(camera.position);
    const v = p.applyMatrix4(camera.matrixWorldInverse);
    const behind = v.z > -0.1;
    v.applyMatrix4(camera.projectionMatrix);
    let x = behind ? -v.x : v.x, y = behind ? -1 : v.y;
    const k = Math.max(Math.abs(x) / 0.88, Math.abs(y) / 0.72);
    const out = behind || k > 1;
    if (out) { x /= k || 1; y /= k || 1; }
    el.style.transform = `translate(${(((x + 1) / 2) * 100).toFixed(2)}vw, ${(((1 - y) / 2) * 100).toFixed(2)}vh)`;
    el.classList.toggle('edge', out);
    const t = el.classList.contains('cover') ? `${tr('riparo')} · ${Math.round(dist)} m` : `${Math.round(dist)} m`;
    const label = el.lastElementChild!;
    if (label.textContent !== t) label.textContent = t;
  }
}
