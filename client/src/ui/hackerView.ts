/**
 * Modalità nascosta ("Ombra"). Si apre scrivendo la parola «ombra» sulla tastiera, in qualsiasi
 * momento (non serve nessun tasto speciale): compare un piccolo pannello con le opzioni.
 *  1  rettangoli rossi attorno agli avversari, anche dietro i muri
 *  2  aggancio con il tasto destro sull'avversario più vicino al mirino
 *  3  colpi infiniti (il caricatore non finisce mai, niente ricarica)
 *  4  velocità dell'aggancio: veloce o istantaneo
 * Con il pannello aperto i tasti 1-4 cambiano le opzioni (e non cambiano arma); si chiude
 * riscrivendo «ombra» o con Esc. Le scelte restano salvate in questo browser.
 * Quando qualcosa è acceso, in alto a destra c'è solo un puntino verde.
 *
 * Rettangoli:
 *  - pieno: si vede (niente in mezzo); tratteggiato e più tenue: è coperto
 *  - sopra: nome e distanza; a sinistra: barra della vita
 *  - bersaglio agganciato: angoli gialli
 *  - chi è alle spalle o fuori dallo schermo: una freccia sul bordo che indica da che parte
 * Si disegnano su una tela 2D sopra il gioco (non tocca la scena 3D), a ogni fotogramma.
 */
import * as THREE from 'three';
import { tr } from '../i18n';

export interface EspEnemy {
  id: number;
  name: string;
  /** piedi */
  pos: { x: number; y: number; z: number };
  crouching: boolean;
  health: number;
  /** si vede senza muri in mezzo */
  visible: boolean;
}

export interface ShadowOptions {
  esp: boolean;
  lock: boolean;
  ammo: boolean;
  /** aggancio istantaneo invece che veloce */
  snap: boolean;
}

const RED = '#ff2b2b';
const LOCK = '#ffd23a';
const WORD = 'ombra';
const STORE = 'uf-ombra';

export class HackerView {
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  /** puntino discreto in alto a destra: dice che qualcosa è acceso */
  private readonly dot: HTMLDivElement;
  private readonly panel: HTMLDivElement;
  private readonly tmp = new THREE.Vector3();
  private readonly camPos = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  readonly opts: ShadowOptions = { esp: false, lock: false, ammo: false, snap: false };
  /** ultime lettere scritte (per riconoscere la parola) */
  private typed = '';
  /** c'è qualcosa disegnato (per non ripulire la tela a vuoto a ogni fotogramma) */
  private drawn = false;
  /** chiamato quando cambia un'opzione */
  onChange: ((o: ShadowOptions) => void) | null = null;

  constructor(parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    Object.assign(this.canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '6' });
    this.g = this.canvas.getContext('2d')!;
    this.dot = document.createElement('div');
    Object.assign(this.dot.style, {
      position: 'fixed', top: '6px', right: '6px', width: '6px', height: '6px', borderRadius: '50%',
      background: '#3dff7a', boxShadow: '0 0 4px #3dff7a', pointerEvents: 'none', zIndex: '7', display: 'none',
    });
    this.panel = document.createElement('div');
    Object.assign(this.panel.style, {
      position: 'fixed', top: '14px', left: '14px', zIndex: '60', display: 'none', minWidth: '270px',
      padding: '10px 12px', background: 'rgba(8,12,10,0.88)', border: '1px solid rgba(61,255,122,0.35)',
      borderLeft: '3px solid #3dff7a', color: '#d8f5e2', font: '600 13px/1.5 "Segoe UI", Arial, sans-serif',
      boxShadow: '0 6px 24px rgba(0,0,0,0.5)', userSelect: 'none',
    });
    parent.append(this.canvas, this.dot, this.panel);
    try {
      Object.assign(this.opts, JSON.parse(localStorage.getItem(STORE) ?? '{}'));
    } catch {
      /* scelte salvate illeggibili: si riparte da spente */
    }
    this.refresh();
    // in fase di "cattura": arriva prima del gioco, così con il pannello aperto 1-4 ed Esc restano qui
    window.addEventListener('keydown', (e) => this.onKey(e), true);
    this.panel.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-o]');
      if (row) this.toggle(Number(row.dataset.o));
    });
  }

  /** Qualcosa è acceso? */
  get on(): boolean {
    return this.opts.esp || this.opts.lock || this.opts.ammo;
  }

  get open(): boolean {
    return this.panel.style.display !== 'none';
  }

  private onKey(e: KeyboardEvent): void {
    // mentre si scrive in un campo (nome del soldato) non si fa nulla
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (e.key.length === 1) {
      this.typed = (this.typed + e.key.toLowerCase()).slice(-WORD.length);
      if (this.typed === WORD) {
        this.typed = '';
        this.panel.style.display = this.open ? 'none' : '';
        this.refresh();
      }
    }
    if (!this.open) return;
    const n = /^Digit([1-4])$/.exec(e.code)?.[1] ?? /^Numpad([1-4])$/.exec(e.code)?.[1];
    if (n || e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (n && !e.repeat) this.toggle(Number(n));
      else if (e.code === 'Escape') this.panel.style.display = 'none';
    }
  }

  private toggle(n: number): void {
    const key = (['esp', 'lock', 'ammo', 'snap'] as const)[n - 1];
    if (!key) return;
    this.opts[key] = !this.opts[key];
    localStorage.setItem(STORE, JSON.stringify(this.opts));
    this.refresh();
    this.onChange?.(this.opts);
  }

  private refresh(): void {
    this.dot.style.display = this.on ? '' : 'none';
    if (!this.opts.esp) this.clear();
    const row = (n: number, label: string, value: string, lit: boolean) =>
      `<div data-o="${n}" style="display:flex;gap:10px;align-items:center;cursor:pointer;padding:2px 0">
        <kbd style="min-width:18px;text-align:center;border:1px solid #3dff7a66;border-radius:3px;font:700 11px/16px monospace;color:#3dff7a">${n}</kbd>
        <span style="flex:1">${label}</span>
        <b style="color:${lit ? '#3dff7a' : '#7d8a82'}">${value}</b></div>`;
    const onOff = (v: boolean) => (v ? tr('ACCESO') : tr('SPENTO'));
    this.panel.innerHTML =
      `<div style="font:800 11px/1 'Segoe UI',Arial;letter-spacing:.22em;color:#3dff7a;margin-bottom:8px">◆ ${tr('OMBRA')}</div>` +
      row(1, tr('Rettangoli rossi sugli avversari'), onOff(this.opts.esp), this.opts.esp) +
      row(2, tr('Aggancio con il tasto destro'), onOff(this.opts.lock), this.opts.lock) +
      row(3, tr('Colpi infiniti'), onOff(this.opts.ammo), this.opts.ammo) +
      row(4, tr('Velocità aggancio'), this.opts.snap ? tr('Istantaneo') : tr('Veloce'), true) +
      `<div style="margin-top:8px;font-size:11px;color:#8aa596">${tr('Scrivi «ombra» o premi Esc per chiudere.')}</div>`;
  }

  clear(): void {
    if (!this.drawn) return;
    this.g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.drawn = false;
  }

  /** Disegna gli avversari visti da `camera`. `locked` = id del bersaglio agganciato. */
  draw(camera: THREE.PerspectiveCamera, enemies: readonly EspEnemy[], locked: number | null): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(window.innerWidth * dpr), H = Math.round(window.innerHeight * dpr);
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    const g = this.g;
    g.clearRect(0, 0, W, H);
    if (!this.opts.esp) return;
    this.drawn = true;
    camera.updateMatrixWorld();
    camera.getWorldPosition(this.camPos);
    camera.getWorldDirection(this.fwd);
    const toScreen = (x: number, y: number, z: number) => {
      this.tmp.set(x, y, z).project(camera);
      return { x: ((this.tmp.x + 1) / 2) * W, y: ((1 - this.tmp.y) / 2) * H };
    };
    // prima i lontani, così i vicini restano sopra
    const list = enemies
      .map((e) => ({ e, d: this.camPos.distanceTo(this.tmp.set(e.pos.x, e.pos.y + 0.9, e.pos.z)) }))
      .sort((a, b) => b.d - a.d);
    const font = (px: number) => `700 ${Math.round(px * dpr)}px "Segoe UI", Arial, sans-serif`;

    for (const { e, d } of list) {
      // davanti o dietro la telecamera?
      this.tmp.set(e.pos.x - this.camPos.x, e.pos.y + 0.9 - this.camPos.y, e.pos.z - this.camPos.z);
      const ahead = this.tmp.dot(this.fwd) > 0.3;
      const top = toScreen(e.pos.x, e.pos.y + (e.crouching ? 1.35 : 1.85), e.pos.z);
      const feet = toScreen(e.pos.x, e.pos.y - 0.05, e.pos.z);
      const h = feet.y - top.y, w = h * 0.45;
      const onScreen = ahead && feet.x > -w && feet.x < W + w && top.y < H && feet.y > 0;
      if (!onScreen) {
        this.edgeArrow(e, W, H, dpr, camera);
        continue;
      }
      const x0 = feet.x - w / 2, y0 = top.y;
      const isLock = e.id === locked;
      g.save();
      g.globalAlpha = e.visible ? 1 : 0.6;
      // contorno nero sotto: il rosso si legge su qualsiasi sfondo
      g.lineWidth = (e.visible ? 4 : 3) * dpr;
      g.strokeStyle = 'rgba(0,0,0,0.65)';
      g.setLineDash(e.visible ? [] : [6 * dpr, 4 * dpr]);
      g.strokeRect(x0, y0, w, h);
      g.lineWidth = (e.visible ? 2 : 1.5) * dpr;
      g.strokeStyle = RED;
      g.strokeRect(x0, y0, w, h);
      g.setLineDash([]);
      if (e.visible) {
        g.fillStyle = 'rgba(255,40,40,0.08)';
        g.fillRect(x0, y0, w, h);
      }
      if (isLock) this.corners(x0, y0, w, h, dpr);
      // barra della vita, a sinistra
      const hp = Math.max(0, Math.min(100, e.health)) / 100;
      const bw = Math.max(3 * dpr, w * 0.06), bx = x0 - bw - 3 * dpr;
      g.fillStyle = 'rgba(0,0,0,0.7)';
      g.fillRect(bx - dpr, y0 - dpr, bw + 2 * dpr, h + 2 * dpr);
      g.fillStyle = hp > 0.5 ? '#3ee36b' : hp > 0.25 ? '#ffc23a' : '#ff3b2b';
      g.fillRect(bx, y0 + h * (1 - hp), bw, h * hp);
      // nome e distanza sopra (da lontano il testo resta leggibile ma non enorme)
      const size = Math.max(10, Math.min(15, 9 + h / dpr / 18));
      g.font = font(size);
      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      const label = `${e.name}  ${tr('{n} m', { n: Math.round(d) })}`;
      g.lineWidth = 3 * dpr;
      g.strokeStyle = 'rgba(0,0,0,0.85)';
      g.strokeText(label, feet.x, y0 - 4 * dpr);
      g.fillStyle = isLock ? LOCK : '#ffffff';
      g.fillText(label, feet.x, y0 - 4 * dpr);
      g.restore();
    }
  }

  /** Angoli gialli attorno al bersaglio agganciato. */
  private corners(x: number, y: number, w: number, h: number, dpr: number): void {
    const g = this.g;
    const L = Math.max(6 * dpr, Math.min(w, h) * 0.28);
    g.lineWidth = 3 * dpr;
    g.strokeStyle = LOCK;
    g.beginPath();
    for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]] as const) {
      g.moveTo(cx, cy + sy * L);
      g.lineTo(cx, cy);
      g.lineTo(cx + sx * L, cy);
    }
    g.stroke();
  }

  /** Freccia sul bordo dello schermo verso chi è fuori inquadratura (solo entro 80 m). */
  private edgeArrow(e: EspEnemy, W: number, H: number, dpr: number, camera: THREE.Camera): void {
    // direzione dell'avversario nello spazio della telecamera (x a destra, y in alto, -z avanti)
    this.tmp.set(e.pos.x, e.pos.y + 0.9, e.pos.z).applyMatrix4(camera.matrixWorldInverse);
    const dist = this.tmp.length();
    if (dist > 80) return;
    const ang = Math.atan2(-this.tmp.y, this.tmp.x);
    const cx = W / 2, cy = H / 2;
    // punto sul bordo (con un margine) lungo quella direzione
    const rx = W / 2 - 28 * dpr, ry = H / 2 - 28 * dpr;
    const k = Math.min(rx / Math.abs(Math.cos(ang) || 1e-6), ry / Math.abs(Math.sin(ang) || 1e-6));
    const px = cx + Math.cos(ang) * k, py = cy + Math.sin(ang) * k;
    const g = this.g;
    const s = (dist < 25 ? 13 : 9) * dpr;
    g.save();
    g.translate(px, py);
    g.rotate(ang);
    g.globalAlpha = e.visible ? 0.95 : 0.6;
    g.beginPath();
    g.moveTo(s, 0);
    g.lineTo(-s * 0.7, -s * 0.7);
    g.lineTo(-s * 0.7, s * 0.7);
    g.closePath();
    g.fillStyle = RED;
    g.fill();
    g.lineWidth = 1.5 * dpr;
    g.strokeStyle = 'rgba(0,0,0,0.8)';
    g.stroke();
    g.restore();
  }
}
