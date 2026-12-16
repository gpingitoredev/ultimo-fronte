/**
 * Interfaccia di gioco (disposizione "battle royale", grafica militare originale):
 *  - vita e scudo in basso a sinistra
 *  - minimappa in alto a destra, sotto: rimasti, uccisioni, tempo
 *  - bussola in alto al centro, registro delle uccisioni in alto a sinistra
 */
import './theme.css';
import './gameHud.css';
import { skull } from './fieldIcons';
import { PIER, type Circle, type MapDef } from '@uf/shared';
import { tr } from '../i18n';

export interface HudZone {
  current: Circle;
  next: Circle;
  stage: 'wait' | 'shrink' | 'closed';
  timeLeft: number;
  /** metri fuori dalla zona (positivo = fuori) */
  outside: number;
}

const MAP_PX = 512;

export class GameHud {
  private readonly el: HTMLDivElement;
  private readonly vitals: HTMLDivElement;
  private readonly hpBar: HTMLDivElement;
  private readonly hpText: HTMLSpanElement;
  private readonly shBar: HTMLDivElement;
  private readonly shText: HTMLSpanElement;
  taken=new Set<number>();
  private readonly mini: HTMLCanvasElement;
  private readonly base: HTMLCanvasElement;
  private readonly compass: HTMLDivElement;
  private readonly alive: HTMLSpanElement;
  private readonly kills: HTMLSpanElement;
  private readonly clock: HTMLSpanElement;
  private readonly feed: HTMLDivElement;
  private readonly fps: HTMLDivElement;
  private readonly half: number;
  private readonly zoneEl: HTMLDivElement;
  private readonly hurtEl: HTMLDivElement;
  private readonly vignette: HTMLDivElement;
  private readonly spec: HTMLDivElement;
  private readonly prompt: HTMLDivElement;
  private zone: HudZone | null = null;
  private hurtFlash = 0;
  private readonly arcs: { el: HTMLDivElement; angle: number; life: number }[] = [];
  private frames = 0;
  private fpsTime = 0;

  constructor(parent: HTMLElement, private readonly map: MapDef) {
    this.half = map.terrain?.half ?? 40;
    parent.insertAdjacentHTML(
      'beforeend',
      `<div class="ghud">
        <div class="g-compass"><div class="g-compass-strip"></div><i></i></div>
        <div class="g-map"><canvas width="180" height="180"></canvas>
          <div class="g-info">
            <span><b>${tr('RIMASTI')}</b><em class="g-alive">—</em></span>
            <span><b>${tr('UCCISIONI')}</b><em class="g-kills">0</em></span>
            <span><b>${tr('TEMPO')}</b><em class="g-clock">0:00</em></span>
          </div>
        </div>
        <div class="g-feed" role="log" aria-label="${tr('Eliminazioni')}"></div>
        <div class="g-vitals">
          <div class="g-shield" hidden><div></div><span>0</span></div>
          <div class="g-medical">
            <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M11 2h10v9h9v10h-9v9H11v-9H2V11h9z"/></svg>
            <strong>100</strong><small>/ 100</small><span>${tr('Vita')}</span>
          </div>
          <div class="g-health" role="meter" aria-label="${tr('Vita')}" aria-valuemin="0" aria-valuemax="100">
            <i></i><div></div>
          </div>
        </div>
        <div class="g-nades" hidden aria-label="${tr('Granate')}"><kbd>G</kbd><svg viewBox="0 0 16 20" width="13" height="16" aria-hidden="true"><path fill="currentColor" d="M6 0h5v3H6zM4 4h8l1 2a6 6 0 1 1-10 0z"/></svg><b>0</b><span>${tr('Granate')}</span></div>
        <div class="g-down" role="status">${skull}<div>${tr('Sei stato eliminato')}<small class="g-down-by"></small></div></div>
        <div class="g-zone"><b></b><span></span></div>
        <div class="g-hurt"></div>
        <div class="g-spec"></div>
        <div class="g-prompt">${tr('Clicca per entrare in battaglia')}</div>
        <div class="g-vignette"></div>
        <div class="g-fps"></div>
      </div>`,
    );
    const q = <T extends Element>(s: string) => parent.querySelector(s) as T;
    this.el = q('.ghud');
    this.vitals = q('.g-vitals');
    this.hpBar = q('.g-health > div');
    this.hpText = q('.g-medical strong');
    this.shBar = q('.g-shield > div');
    this.shText = q('.g-shield > span');
    this.mini = q('.g-map canvas');
    this.compass = q('.g-compass-strip');
    this.alive = q('.g-alive');
    this.kills = q('.g-kills');
    this.clock = q('.g-clock');
    this.feed = q('.g-feed');
    this.fps = q('.g-fps');
    this.zoneEl = q('.g-zone');
    this.hurtEl = q('.g-hurt');
    this.vignette = q('.g-vignette');
    this.spec = q('.g-spec');
    this.prompt = q('.g-prompt');
    this.base = this.drawBase();
    this.buildCompass();
  }

  setVisible(v: boolean): void {
    this.el.style.display = v ? '' : 'none';
  }

  /** Disegna una volta la mappa vista dall'alto: terreno, strade, sabbia, mare, edifici. */
  private drawBase(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = c.height = MAP_PX;
    const g = c.getContext('2d')!;
    const t = this.map.terrain;
    const img = g.createImageData(MAP_PX, MAP_PX);
    for (let py = 0; py < MAP_PX; py++) {
      for (let px = 0; px < MAP_PX; px++) {
        const x = (px / MAP_PX) * 2 * this.half - this.half;
        const z = (py / MAP_PX) * 2 * this.half - this.half;
        let r = 118, gg = 112, b = 78;
        if (t) {
          const h = t.height(x, z);
          const shade = Math.max(0.65, Math.min(1.2, 0.9 + (t.height(x - 1, z - 1) - h) * 0.25));
          if (t.seaLevel !== undefined && h < t.seaLevel) {
            const depth = Math.min(1, (t.seaLevel - h) / 1.1);
            [r, gg, b] = [101 - depth * 58, 139 - depth * 62, 132 - depth * 43];
          }
          else if ((t.sand?.(x, z) ?? 0) > 0.5) [r, gg, b] = [196, 178, 136];
          else if (t.paved(x, z) > 0.5) [r, gg, b] = [150, 140, 122];
          r *= shade;
          gg *= shade;
          b *= shade;
        }
        const i = (py * MAP_PX + px) * 4;
        img.data[i] = r;
        img.data[i + 1] = gg;
        img.data[i + 2] = b;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    // edifici e oggetti grandi
    const toPx = (v: number) => ((v + this.half) / (2 * this.half)) * MAP_PX;
    for (const p of this.map.placements ?? []) {
      if (p.m === 'pier' || p.m === 'dory' || p.m === 'granite') {
        g.save();
        g.translate(toPx(p.x), toPx(p.z));
        g.rotate(-p.ry);
        const unit = MAP_PX / (2 * this.half);
        g.scale(unit, unit);
        g.fillStyle = p.m === 'pier' ? '#836643' : p.m === 'dory' ? '#73513a' : '#676257';
        if (p.m === 'pier') g.fillRect(-PIER.width / 2, -PIER.length / 2, PIER.width, PIER.length);
        else {
          g.beginPath();
          g.ellipse(0, 0, 1, p.m === 'dory' ? 2.32 : 1.16, 0, 0, 2 * Math.PI);
          g.fill();
        }
        g.restore();
        continue;
      }
      const big = p.m.startsWith('floor') ? 'rgba(54,46,38,0.9)' : p.m === 'hedge' ? 'rgba(52,70,38,0.95)' : p.m === 'bunker' ? 'rgba(90,90,84,1)' : null;
      if (!big || p.y > (this.map.terrain?.height(p.x, p.z) ?? 0) + 1) continue;
      g.save();
      g.translate(toPx(p.x), toPx(p.z));
      g.rotate(-p.ry);
      g.fillStyle = big;
      const s = (3 / (2 * this.half)) * MAP_PX;
      if (p.m === 'bunker') g.fillRect(-s * 1.2, -s, s * 2.4, s * 2);
      else if (p.m === 'hedge') g.fillRect(0, -s * 0.2, s * 1.33, s * 0.4);
      else g.fillRect(0, -s, s, s);
      g.restore();
    }
    return c;
  }

  private buildCompass(): void {
    const labels: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: tr('SO'), 270: tr('O'), 315: tr('NO') };
    this.compass.innerHTML = Array.from({ length: 3 }, () =>
      Array.from({ length: 24 }, (_, i) => {
        const a = i * 15;
        const l = labels[a];
        return `<span class="${l ? 'big' : ''}">${l ?? a}</span>`;
      }).join(''),
    ).join('');
  }

  killFeed(text: string): void {
    const d = document.createElement('div');
    d.className = 'g-kill';
    // I nomi di rete arrivano già convertiti in testo da Battle.present.
    d.innerHTML = `${skull}<div>${text}</div>`;
    d.classList.toggle('personal', !!d.querySelector('b.me'));
    this.feed.prepend(d);
    setTimeout(() => d.classList.add('out'), 4500);
    setTimeout(() => d.remove(), 5200);
    while (this.feed.children.length > 5) this.feed.lastElementChild?.remove();
  }

  /**
   * Chi ci ha eliminato, sotto la scritta «Sei stato eliminato» (null = nessuno: zona o caduta).
   * Il nome arriva dalla rete: lo si mette come testo, mai come HTML.
   */
  setKiller(name: string | null, weapon = '', head = false): void {
    const by = this.el.querySelector('.g-down-by') as HTMLElement;
    by.replaceChildren();
    if (!name) return;
    const b = document.createElement('b');
    b.textContent = name;
    const [before, after = ''] = tr('da {nome}').split('{nome}');
    by.append(before ?? '', b, after);
    const extra = [weapon && weapon !== 'zona' ? tr(weapon) : '', head ? tr('alla testa') : ''].filter(Boolean).join(' · ');
    if (extra) by.append(` · ${extra}`);
  }

  /** Quante granate restano (null = modalità senza granate: il riquadro sparisce). */
  setGrenades(n: number | null): void {
    const box = this.el.querySelector('.g-nades') as HTMLElement;
    box.hidden = n === null;
    if (n === null) return;
    const b = box.querySelector('b')!;
    if (b.textContent !== String(n)) {
      b.textContent = String(n);
      // piccolo "salto" quando il numero cambia, per accorgersene
      box.classList.remove('bump');
      void box.offsetWidth;
      box.classList.add('bump');
    }
    box.classList.toggle('empty', n === 0);
  }

  /** Svuota il registro delle uccisioni (cambio di modalità). */
  clearFeed(): void {
    this.feed.innerHTML = '';
  }

  /** Invito a cliccare (la partita è iniziata ma il mouse non è ancora "catturato"). */
  setPrompt(show: boolean): void {
    this.el.classList.toggle('prompting', show);
    this.prompt.style.display = show ? '' : 'none';
  }

  setZone(z: HudZone | null): void {
    this.zone = z;
  }

  /** Colpo subito: arco rosso che indica da dove arriva (angolo rispetto alla visuale) e bordo rosso. */
  hurt(angle: number | null, strength: number): void {
    this.hurtFlash = Math.min(1, this.hurtFlash + 0.25 + strength / 60);
    if (angle === null) return;
    const el = document.createElement('div');
    el.className = 'g-arc';
    this.hurtEl.appendChild(el);
    this.arcs.push({ el, angle, life: 1.2 });
  }

  update(dt: number, s: { spectating?: string | null; specNote?: string; specHint?: boolean; mates?: { x: number; z: number; name: string }[]; x: number; z: number; yaw: number; health: number; shield: number; kills: number; alive: number | null; time: number; showFps: boolean }): void {
    // vita e scudo
    const hp = Math.min(100, Math.max(0, Math.ceil(s.health)));
    if (this.vitals.dataset.hp !== String(hp)) {
      this.vitals.dataset.hp = String(hp);
      this.hpText.textContent = String(hp);
      this.hpBar.parentElement!.setAttribute('aria-valuenow', String(hp));
      this.vitals.style.setProperty('--life', `${hp}%`);
      this.vitals.classList.toggle('low', hp > 0 && hp <= 25);
      this.el.classList.toggle('down', hp === 0);
    }
    const shield = Math.max(0, Math.min(100, Math.ceil(s.shield)));
    if (this.shText.textContent !== String(shield)) {
      this.shBar.parentElement!.hidden = shield === 0;
      this.shBar.style.width = `${shield}%`;
      this.shText.textContent = String(shield);
    }
    this.kills.textContent = String(s.kills);
    this.alive.textContent = s.alive === null ? '—' : String(s.alive);
    const m = Math.floor(s.time / 60);
    this.clock.textContent = `${m}:${String(Math.floor(s.time % 60)).padStart(2, '0')}`;

    // zona: avviso e tempo
    const z = this.zone;
    this.zoneEl.style.display = z ? '' : 'none';
    if (z) {
      const out = z.outside > 0;
      const t = Math.max(0, Math.ceil(z.timeLeft));
      const mmss = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
      (this.zoneEl.firstElementChild as HTMLElement).textContent = out ? tr('Sei fuori dalla zona') : z.stage === 'shrink' ? tr('La zona si restringe') : z.stage === 'closed' ? tr('Zona chiusa') : tr('Prossima zona tra');
      (this.zoneEl.lastElementChild as HTMLElement).textContent = z.stage === 'closed' ? '' : mmss;
      this.zoneEl.classList.toggle('out', out);
      this.zoneEl.classList.toggle('moving', z.stage === 'shrink');
    }
    // bordo rosso: colpi subiti e fuori dalla zona
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.6);
    const low = s.health < 35 ? (35 - s.health) / 35 : 0;
    this.vignette.style.opacity = String(Math.min(1, this.hurtFlash + low * 0.5 + (z && z.outside > 0 ? 0.35 + 0.15 * Math.sin(performance.now() / 250) : 0)));
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i]!;
      a.life -= dt;
      a.el.style.transform = `translate(-50%, -50%) rotate(${a.angle}rad)`;
      a.el.style.opacity = String(Math.min(1, a.life * 1.5));
      if (a.life <= 0) {
        a.el.remove();
        this.arcs.splice(i, 1);
      }
    }

    // bussola: 15° = 40 px; la striscia è ripetuta 3 volte per poter scorrere
    const heading = ((-s.yaw * 180) / Math.PI + 360) % 360; // yaw 0 = nord (-Z)
    this.compass.style.transform = `translateX(${200 - ((24 + heading / 15) * 40 + 20)}px)`;

    // minimappa centrata sul giocatore (nord in alto)
    const g = this.mini.getContext('2d')!;
    const W = this.mini.width;
    const scale = MAP_PX / (2 * this.half); // pixel della base per metro
    const cx = (s.x + this.half) * scale;
    const cz = (s.z + this.half) * scale;
    const span = 38 * scale; // la minimappa mostra 38 m attorno al giocatore
    g.fillStyle = '#2a2a22';
    g.fillRect(0, 0, W, W);
    g.drawImage(this.base, cx - span, cz - span, span * 2, span * 2, 0, 0, W, W);
    // zona attuale (bordo rosso, fuori oscurato) e prossima (bordo bianco)
    if (z) {
      const k = W / (span * 2) * scale; // pixel della minimappa per metro
      const px = (x: number) => W / 2 + (x - s.x) * k;
      const pz = (zz: number) => W / 2 + (zz - s.z) * k;
      g.save();
      g.beginPath();
      g.rect(0, 0, W, W);
      g.arc(px(z.current.x), pz(z.current.z), z.current.r * k, 0, Math.PI * 2, true);
      g.fillStyle = 'rgba(160, 40, 20, 0.35)';
      g.fill('evenodd');
      g.lineWidth = 2;
      g.strokeStyle = '#e8503a';
      g.beginPath();
      g.arc(px(z.current.x), pz(z.current.z), z.current.r * k, 0, Math.PI * 2);
      g.stroke();
      if (z.stage !== 'closed') {
        g.setLineDash([5, 4]);
        g.strokeStyle = 'rgba(255,255,255,0.85)';
        g.beginPath();
        g.arc(px(z.next.x), pz(z.next.z), Math.max(1, z.next.r * k), 0, Math.PI * 2);
        g.stroke();
      }
      g.restore();
    }
    // Piccoli forzieri in ambra, solo entro il quartiere visibile.
    const km=W/(span*2)*scale;
    this.map.supplies?.forEach(({pos},i)=>{
      if(this.taken.has(i)||Math.hypot(pos.x-s.x,pos.z-s.z)>29)return;
      const x=Math.round(W/2+(pos.x-s.x)*km),y=Math.round(W/2+(pos.z-s.z)*km);
      g.fillStyle='#13202a';g.fillRect(x-5,y-4,10,8);
      g.fillStyle='#ffcb66';g.fillRect(x-4,y-3,8,2);g.fillRect(x-4,y,8,3);
      g.fillStyle='#593e2c';g.fillRect(x-1,y-1,2,2);
    });
    // compagni di squadra: punti azzurri
    for (const m of s.mates ?? []) {
      const kk = (W / (span * 2)) * scale;
      const mx = W / 2 + (m.x - s.x) * kk, mz = W / 2 + (m.z - s.z) * kk;
      g.fillStyle = '#6fb4f0';
      g.strokeStyle = '#0b1420';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(Math.max(5, Math.min(W - 5, mx)), Math.max(5, Math.min(W - 5, mz)), 5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    // chi si sta seguendo dopo essere stati eliminati
    this.spec.style.display = s.spectating ? '' : 'none';
    // mentre si segue qualcuno la scritta grande dell'eliminazione lascia il posto a questa
    this.el.classList.toggle('watching', !!s.spectating);
    const label = s.spectating ? `${s.spectating}|${s.specNote ?? ''}|${s.specHint ? 1 : 0}` : '';
    if (s.spectating && this.spec.dataset.label !== label) {
      this.spec.dataset.label = label;
      const note = s.specNote ? ` <em>${s.specNote}</em>` : '';
      const hint = s.specHint ? `<small>${tr('Spazio: segui un altro giocatore')}</small>` : '';
      this.spec.innerHTML = tr('Segui {nome}', { nome: `<b>${s.spectating.replace(/[<>&]/g, '')}</b>` }) + note + hint;
    }
    // freccia del giocatore
    g.save();
    g.translate(W / 2, W / 2);
    g.rotate(-s.yaw);
    g.fillStyle = '#ffe2a0';
    g.strokeStyle = '#1a1610';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -9);
    g.lineTo(6, 7);
    g.lineTo(0, 3);
    g.lineTo(-6, 7);
    g.closePath();
    g.stroke();
    g.fill();
    g.restore();

    this.frames++;
    this.fpsTime += dt;
    if (this.fpsTime > 0.5) {
      this.fps.textContent = s.showFps ? `${Math.round(this.frames / this.fpsTime)} FPS` : '';
      this.frames = 0;
      this.fpsTime = 0;
    }
  }
}
