/**
 * Racconto animato tra una missione e l'altra: il capitano davanti alla carta, poi la lettera di Tom.
 *
 * Una scena è una lista di passi: ogni passo è una battuta del copione più quello che si vede mentre
 * viene detta. Il tempo lo dà la voce (public/voce/<id>.mp3); se il file manca, si stima dal testo,
 * così il racconto funziona anche solo con i sottotitoli.
 */
import './racconto.css';
import { asset } from '../asset';
import copione from './copione.json';
import { Carta, SPENTO, dolce, type Strati, type Vista } from './carta';
import { tr } from '../i18n';

interface Passo {
  id: string;
  scena: 'carta' | 'lettera';
  vista?: Vista;
  /** cosa si accende entro la fine del movimento */
  strati?: Partial<Strati>;
  /** cosa cresce per tutta la battuta */
  lento?: Partial<Strati>;
  /** silenzio dopo la battuta (s) */
  pausa?: number;
}

/** Prologo della missione 1 (docs/campagna/COPIONE.md). */
export const PROLOGO: Passo[] = [
  { id: 'c1_01', scena: 'carta', vista: { x: 4, y: -2, w: 46 }, lento: { omaha: 1 }, pausa: 0.7 },
  { id: 'c1_02', scena: 'carta', vista: { x: 0.45, y: 0.12, w: 3.9 }, strati: { omaha: 1, settori: 1 }, lento: { dogGreen: 1, strada: 0.24 }, pausa: 0.6 },
  { id: 'c1_03', scena: 'carta', vista: { x: 0.6, y: -0.25, w: 4.6 }, strati: { strada: 0.24 }, lento: { aerei: 1, navi: 1 }, pausa: 1.1 },
  { id: 'c1_04', scena: 'carta', vista: { x: 0.35, y: 0.12, w: 2.5 }, strati: { navi: 0, aerei: 0, nemici: 1, buio: 0.18 }, pausa: 1.6 },
  { id: 'c1_05', scena: 'carta', vista: { x: 0.2, y: 0.1, w: 3.2 }, strati: { buio: 0, ora: 1, nemici: 0.999, ostacoli: 1 }, lento: { percorso: 0.2 }, pausa: 0.5 },
  { id: 'c1_06', scena: 'carta', vista: { x: -6, y: 2, w: 26 }, strati: { ora: 0, ostacoli: 0, settori: 0, nemici: 0, strada: 1 }, lento: { percorso: 1, buio: 0.82 }, pausa: 1.4 },
  { id: 'm1_01', scena: 'lettera', pausa: 0.6 },
  { id: 'm1_02', scena: 'lettera', pausa: 0.6 },
  { id: 'm1_03', scena: 'lettera', pausa: 1.6 },
];

const TESTI = new Map(copione.map((b) => [b.id, { ...b, testo: tr(b.testo) }]));
const CHI: Record<string, string> = { capitano: tr('Capitano Marsh'), tom: 'Tom Hale' };
const MOVIMENTO = 2.4;

export class Racconto {
  private readonly el = document.createElement('div');
  private readonly carta: Carta;
  private readonly mare: CanvasRenderingContext2D;
  private readonly voce = new Audio();
  private passi: Passo[] = [];
  private i = -1;
  private t = 0;
  private durata = 1;
  private da: { v: Vista; s: Strati } = { v: { x: 10, y: -10, w: 420 }, s: { ...SPENTO } };
  private ora = { v: { ...this.da.v }, s: { ...SPENTO } };
  private raf = 0;
  private ultimo = 0;
  private tempo = 0;
  private fine: () => void = () => undefined;
  private premuto = 0;
  private finito = false;

  constructor(parent: HTMLElement, private readonly audio: { sfxVolume: number }) {
    this.el.className = 'racconto';
    this.el.hidden = true;
    this.el.innerHTML = `
      <canvas class="rc-carta" aria-hidden="true"></canvas>
      <canvas class="rc-mare" aria-hidden="true"></canvas>
      <div class="rc-foglio"><p></p></div>
      <div class="rc-testa"><small>${tr('Campagna · Missione 1')}</small><b>Dog Green</b></div>
      <div class="rc-sotto" aria-live="polite"><small></small><p></p></div>
      <button class="rc-salta"><i class="kbd">${tr('Spazio')}</i><span>${tr('Tieni premuto per saltare')}</span><u></u></button>
      <div class="rc-fine"><small>${tr('Costa della Normandia — 6 giugno 1944, ore 6:30')}</small><b>Dog Green</b>
        <button class="rc-esci">${tr('Continua')}</button></div>`;
    parent.appendChild(this.el);
    this.carta = new Carta(this.q<HTMLCanvasElement>('.rc-carta'));
    this.mare = this.q<HTMLCanvasElement>('.rc-mare').getContext('2d')!;
    const salta = this.q<HTMLButtonElement>('.rc-salta');
    const giu = () => (this.premuto = Math.max(this.premuto, 0.001));
    const su = () => (this.premuto = 0);
    salta.addEventListener('pointerdown', giu);
    window.addEventListener('pointerup', su);
    window.addEventListener('keydown', (e) => {
      if (this.el.hidden) return;
      // il menu sotto non deve ricevere i tasti
      e.stopImmediatePropagation();
      if (e.code === 'Space' && !this.finito) { e.preventDefault(); if (!e.repeat) giu(); }
      if (e.code === 'Escape') this.chiudi();
    }, true);
    window.addEventListener('keyup', (e) => { if (e.code === 'Space') su(); }, true);
    this.q<HTMLButtonElement>('.rc-esci').onclick = () => this.chiudi();
  }

  private q<T extends HTMLElement>(s: string): T {
    return this.el.querySelector(s) as T;
  }

  get aperto(): boolean {
    return !this.el.hidden;
  }

  avvia(passi: Passo[], fine: () => void): void {
    this.passi = passi;
    this.fine = fine;
    this.finito = false;
    this.premuto = 0;
    this.tempo = 0;
    this.da = { v: { x: 10, y: -10, w: 420 }, s: { ...SPENTO } };
    this.ora = { v: { ...this.da.v }, s: { ...SPENTO } };
    this.el.hidden = false;
    this.el.dataset.scena = 'carta';
    this.passo(0);
    this.ultimo = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.giro);
  }

  private chiudi(): void {
    if (this.el.hidden) return;
    cancelAnimationFrame(this.raf);
    this.voce.pause();
    this.el.hidden = true;
    this.fine();
  }

  private passo(i: number): void {
    this.i = i;
    this.t = 0;
    const p = this.passi[i];
    this.voce.pause();
    if (!p) {
      this.finito = true;
      this.el.dataset.scena = 'fine';
      this.q<HTMLButtonElement>('.rc-esci').focus();
      return;
    }
    this.da = { v: { ...this.ora.v }, s: { ...this.ora.s } };
    const b = TESTI.get(p.id)!;
    this.durata = 0.8 + b.testo.length / 12.5; // finché non si conosce la durata vera
    this.el.dataset.scena = p.scena;
    this.q('.rc-sotto small').textContent = CHI[b.chi] ?? b.chi;
    this.q('.rc-sotto p').textContent = b.testo;
    this.voce.src = asset(`voce/${p.id}.mp3`);
    this.voce.volume = Math.min(1, this.audio.sfxVolume * 1.2);
    this.voce.onloadedmetadata = () => { if (Number.isFinite(this.voce.duration)) this.durata = this.voce.duration; };
    void this.voce.play().catch(() => undefined);
  }

  private readonly giro = (adesso: number): void => {
    const dt = Math.min(0.1, (adesso - this.ultimo) / 1000);
    this.ultimo = adesso;
    this.tempo += dt;
    this.t += dt;
    if (this.premuto > 0 && !this.finito) {
      this.premuto += dt;
      if (this.premuto > 0.8) { this.premuto = 0; this.passo(this.passi.length); }
    }
    this.q('.rc-salta u').style.transform = `scaleX(${Math.min(1, this.premuto / 0.8)})`;
    const p = this.passi[this.i];
    if (p) {
      // la battuta finisce quando finisce la voce, non prima
      const parla = !this.voce.paused && !this.voce.ended && this.voce.readyState > 2;
      // se il computer rallenta, le immagini recuperano: il tempo giusto è quello della voce
      if (this.voce.currentTime > 0) this.t = Math.max(this.t, this.voce.ended ? this.durata : this.voce.currentTime);
      if (p.scena === 'carta') this.disegnaCarta(p);
      else this.disegnaLettera(p);
      if (!parla && this.t > this.durata + (p.pausa ?? 0.5)) this.passo(this.i + 1);
    }
    this.raf = requestAnimationFrame(this.giro);
  };

  private disegnaCarta(p: Passo): void {
    const a = dolce(this.t / MOVIMENTO), v = p.vista ?? this.da.v, d = this.da.v;
    // la larghezza cambia in proporzione (zoom regolare), il centro segue la larghezza
    const w = d.w * (v.w / d.w) ** a;
    const c = Math.abs(v.w - d.w) > 1e-3 ? (w - d.w) / (v.w - d.w) : a;
    this.ora.v = { x: d.x + (v.x - d.x) * c, y: d.y + (v.y - d.y) * c, w };
    const s = { ...this.da.s };
    for (const k of Object.keys(s) as (keyof Strati)[]) {
      const breve = p.strati?.[k], lungo = p.lento?.[k];
      if (breve !== undefined) s[k] += (breve - s[k]) * a;
      else if (lungo !== undefined) s[k] += (lungo - s[k]) * Math.min(1, Math.max(0, this.t - 0.8) / Math.max(1, this.durata - 1));
    }
    this.ora.s = s;
    this.carta.disegna(this.tempo, this.ora.v, s);
  }

  /** Mare di notte, la lettera che si scrive e il conto di Doyle. */
  private disegnaLettera(p: Passo): void {
    const scritto = this.passi.slice(0, this.i).filter((x) => x.scena === 'lettera').map((x) => TESTI.get(x.id)!.testo);
    const testo = TESTI.get(p.id)!.testo;
    const n = Math.ceil(testo.length * Math.min(1, this.t / this.durata));
    const foglio = this.q('.rc-foglio p');
    const nuovo = [...scritto, testo.slice(0, n)].join('\n');
    if (foglio.textContent !== nuovo) foglio.textContent = nuovo;

    const g = this.mare, c = g.canvas, dpr = Math.min(2, devicePixelRatio);
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cielo = g.createLinearGradient(0, 0, 0, h);
    cielo.addColorStop(0, '#0a1118');
    cielo.addColorStop(0.46, '#2a3a42');
    cielo.addColorStop(0.5, '#1a2a32');
    cielo.addColorStop(1, '#05090c');
    g.fillStyle = cielo;
    g.fillRect(0, 0, w, h);
    const u = Math.min(w, h * 1.7) / 1000;
    for (let i = 0; i < 16; i++) {
      const f = i / 16, y0 = h * (0.5 + 0.5 * f * f), amp = (2 + 26 * f * f) * u;
      // le navi stanno tra le onde lontane
      if (i === 3) {
        for (let k = 0; k < 6; k++) {
          const x = w * (0.04 + k * 0.18), y = y0 - 2 * u + Math.sin(this.tempo * 0.6 + k) * 2 * u, r = (0.6 + ((k * 7) % 5) * 0.14) * u;
          g.fillStyle = '#0b141a';
          g.beginPath();
          g.moveTo(x - 46 * r, y - 10 * r); g.lineTo(x + 50 * r, y - 12 * r); g.lineTo(x + 38 * r, y + 8 * r); g.lineTo(x - 38 * r, y + 8 * r);
          g.fill();
          g.fillRect(x - 12 * r, y - 26 * r, 26 * r, 18 * r);
          g.fillRect(x - 1 * r, y - 44 * r, 3 * r, 22 * r);
        }
      }
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w + 12; x += 12) g.lineTo(x, y0 + Math.sin(x / (44 + 130 * f) / u + this.tempo * (0.5 + f) + i * 1.9) * amp + Math.sin(x / (90 * u) - this.tempo * 0.7 + i) * amp * 0.4);
      g.lineTo(w, h);
      g.fillStyle = `rgb(${18 - 10 * f},${34 - 20 * f},${42 - 24 * f})`;
      g.fill();
      g.strokeStyle = `rgba(170,200,205,${0.16 + 0.1 * (1 - f)})`;
      g.lineWidth = 1.3 * u;
      g.stroke();
    }
    if (p.id === 'm1_03') {
      // conta fino a trecento, poi ricomincia
      const f = Math.min(1, this.t / this.durata);
      const conto = f < 0.78 ? Math.round(300 * dolce(f / 0.78)) : Math.max(1, Math.round((f - 0.78) * 40));
      g.globalAlpha = Math.min(1, this.t);
      g.fillStyle = '#f0b64a';
      g.font = `700 ${120 * u}px 'DIN Condensed','Bahnschrift','Arial Narrow',sans-serif`;
      g.textAlign = 'center';
      g.fillText(String(conto), w * 0.8, h * 0.36);
      g.globalAlpha = 1;
    }
  }
}
