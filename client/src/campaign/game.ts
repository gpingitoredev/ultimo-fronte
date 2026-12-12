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
  type CampaignSave, type Checkpoint, type Difficulty, type DirectorEvent, type EnemyDef, type GunnerBrain, type Mission, type Vec3,
} from '@uf/shared';
import { asset } from '../asset';
import { PLAYER_ID, type Battle } from '../game/battle';
import type { WeaponController } from '../weapons/controller';
import copione from './copione.json';

const KEY = 'uf.campagna';
const LINES = new Map(copione.map((b) => [b.id, b]));
const NAMES: Record<string, string> = { brandt: 'Brandt', ferrara: 'Ferrara', carter: 'Carter', whitlock: 'Whitlock', doyle: 'Doyle', tom: 'Tom', capitano: 'Capitano Marsh' };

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
  private guns: { id: number; brain: GunnerBrain }[] = [];
  /** cadute di seguito nello stesso tratto: dopo tre, le mitragliatrici rallentano */
  private falls = { stage: -1, count: 0 };
  /** tratto in cui l'infermiere ha già rialzato chi gioca */
  private saved = -1;
  private wasDown = false;
  private hadAim = false;
  private tipIn = 0;

  constructor(parent: HTMLElement, private readonly host: CampaignHost) {
    this.el.className = 'cg';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="cg-goal" role="status"><small>Obiettivo</small><b></b><span></span><i><u></u></i></div>
      <div class="cg-mark"><i></i><span></span></div>
      <div class="cg-toast" role="status"></div>
      <div class="cg-order"><i class="kbd">F</i><span></span></div>
      <div class="cg-down" role="status"><b>Sei a terra</b><span>Whitlock sta arrivando, non muoverti</span></div>
      <div class="cg-line" aria-live="polite"><small></small><p></p></div>
      <div class="cg-fall"><b>Sei caduto</b><span>Si riparte dal checkpoint</span></div>
      <div class="cg-end"><small>Missione compiuta</small><b></b>
        <div><span><b class="cg-k"></b><em>eliminati</em></span><span><b class="cg-t"></b><em>tempo</em></span></div>
        <button class="cg-menu">Torna al menu</button></div>`;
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
    const stage = c?.mission === m.id ? m.stages[c.stage] : undefined;
    return c && stage ? { ...c, name: stage.checkpoint ?? stage.objective } : null;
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
    return this.begin();
  }

  private async begin(): Promise<boolean> {
    const { battle, weapons } = this.host;
    const m = this.mission!, from = this.from, run = ++this.run;
    this.director = null;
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
    this.director = new Director(m, from?.stage ?? 0);
    this.handle(this.director.begin());
    return true;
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
    for (const g of m.guns ?? []) {
      if (taken.has(g.group)) continue;
      const gun = b.addGun(g, battery);
      this.guns.push(gun);
      this.groups.set(g.group, [...(this.groups.get(g.group) ?? []), gun.id]);
    }
    if (!m.squad) return;
    this.squad = new Squad(b.match!, b.grid, b.covers(m.guns ?? []), PLAYER_ID);
    const sn = Math.sin(start.yaw), cs = Math.cos(start.yaw);
    m.squad.forEach((d, i) => {
      // due file dietro e ai lati
      const side = (i % 2 ? 1 : -1) * (2 + Math.floor(i / 2) * 1.7), back = 1.5 + (i % 3);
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
    this.toast(at ? 'Squadra · avanti lì' : 'Squadra · con me');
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
    const prey = g.type === 'eliminate' ? enemies.find((s) => s.alive && this.groups.get(g.group)?.includes(s.id))?.move.pos : g.area;
    this.squad?.step(dt, prey ?? null, danger);
    // quando chi ti puntava si ferma a ricaricare, Brandt lo dice
    const aimed = this.guns.some((k) => k.brain.target === PLAYER_ID && k.brain.phase === 'beat');
    this.tipIn -= dt;
    if (this.hadAim && !aimed && this.tipIn <= 0 && this.squad && !me.down && pos.z < -8) {
      this.tipIn = 17;
      if (!this.queue.length) this.say(['m1_10']);
    }
    this.hadAim = aimed;
  }

  stop(): void {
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
  step(dt: number, pos: { x: number; z: number }): void {
    const d = this.director;
    if (!d) return;
    if (this.restartIn >= 0) {
      this.restartIn -= dt;
      if (this.restartIn < 0) void this.begin();
      return;
    }
    if (d.done) return;
    this.time += dt;
    this.team(dt, pos);
    for (const a of this.arriving) a.left -= dt;
    for (const a of this.arriving.filter((x) => x.left <= 0)) this.enemy(a.def);
    this.arriving = this.arriving.filter((a) => a.left > 0);
    this.handle(d.step(dt, { pos, alive: (g) => this.alive(g) }));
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
          difficulty: this.host.difficulty(),
          weapons: this.host.weapons.slots.map((s) => ({ id: s.def.id, ammo: s.ammo, reserve: s.reserve })),
          kills: this.kills,
          time: Math.round(this.time),
        };
        this.store(withCheckpoint(this.save, this.from));
        this.toast(`Checkpoint · ${e.name}`);
      } else if (e.type === 'stage') {
        for (const def of e.stage.enemies ?? []) {
          if (def.delay) this.arriving.push({ def, left: def.delay });
          else this.enemy(def);
        }
        this.q('.cg-goal b').textContent = e.stage.objective;
        this.say(e.stage.lines ?? []);
      } else {
        const r = { kills: this.kills, time: Math.round(this.time) };
        this.store(withCompleted(this.save, this.mission!.id, r));
        this.from = null;
        this.say(this.mission!.outro ?? []);
        this.q('.cg-end > b').textContent = this.mission!.title;
        this.q('.cg-k').textContent = String(r.kills);
        this.q('.cg-t').textContent = `${Math.floor(r.time / 60)}:${String(r.time % 60).padStart(2, '0')}`;
        this.el.classList.add('ended');
        this.host.finished();
      }
    }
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

  private speak(dt: number): void {
    const playing = !this.voice.paused && !this.voice.ended;
    this.lineLeft -= dt;
    if (this.lineLeft > 0 || playing) return;
    const id = this.queue.shift();
    this.q('.cg-line').classList.toggle('on', id !== undefined);
    if (!id) return;
    const line = LINES.get(id)!;
    this.q('.cg-line small').textContent = NAMES[line.chi] ?? line.chi;
    this.q('.cg-line p').textContent = line.testo;
    this.lineLeft = 1 + line.testo.length / 16;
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
    this.toastLeft -= dt;
    this.q('.cg-toast').classList.toggle('on', this.toastLeft > 0);
    if (d.done) return;
    const order = this.q('.cg-order');
    order.hidden = !this.squad;
    const said = this.squad?.order.type === 'go' ? 'Squadra: con me' : 'Squadra: avanti lì';
    if (order.lastElementChild!.textContent !== said) order.lastElementChild!.textContent = said;

    const g = d.stage.goal;
    const bar = this.q('.cg-goal > i');
    bar.hidden = g.type !== 'hold';
    let detail = '';
    let at: { x: number; y: number; z: number } | null = null;
    if (g.type === 'eliminate') {
      const n = this.alive(g.group);
      detail = n === 1 ? 'ne resta uno' : `ne restano ${n}`;
      // l'ultimo si segna sulla mappa, altrimenti cercarlo annoia
      const last = n === 1 ? this.groups.get(g.group)?.map((id) => this.host.battle.match?.get(id)).find((s) => s?.alive) : undefined;
      if (last) at = { x: last.move.pos.x, y: last.move.pos.y + 2.1, z: last.move.pos.z };
    } else {
      const a = g.area;
      const dist = Math.max(0, Math.hypot(camera.position.x - a.x, camera.position.z - a.z) - a.r);
      at = dist > 0 ? { x: a.x, y: this.host.groundHeight(a.x, a.z) + 1.7, z: a.z } : null;
      if (g.type === 'hold') {
        const left = Math.ceil(g.seconds - d.held);
        detail = dist > 0 ? 'torna in posizione' : `ancora ${left} s`;
        this.q('.cg-goal u').style.transform = `scaleX(${Math.min(1, d.held / g.seconds)})`;
      } else detail = `${Math.ceil(dist)} m`;
    }
    const span = this.q('.cg-goal > span');
    if (span.textContent !== detail) span.textContent = detail;
    this.mark(at, camera);
  }

  /** Segnaposto sul punto da raggiungere; se è fuori dallo schermo resta sul bordo. */
  private mark(at: { x: number; y: number; z: number } | null, camera: THREE.PerspectiveCamera): void {
    const el = this.q('.cg-mark');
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
    const t = `${Math.round(dist)} m`;
    const label = el.lastElementChild!;
    if (label.textContent !== t) label.textContent = t;
  }
}
