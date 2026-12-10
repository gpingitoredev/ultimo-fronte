/**
 * Interfaccia di gioco (disposizione "battle royale", grafica militare originale):
 *  - vita e scudo in basso al centro
 *  - minimappa in alto a destra, sotto: rimasti, uccisioni, tempo
 *  - bussola in alto al centro, registro delle uccisioni in alto a sinistra
 */
import './theme.css';
import './gameHud.css';
import type { Circle, MapDef } from '@uf/shared';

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
  private readonly hpBar: HTMLDivElement;
  private readonly hpText: HTMLSpanElement;
  private readonly shBar: HTMLDivElement;
  private readonly shText: HTMLSpanElement;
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
            <span><b>RIMASTI</b><em class="g-alive">—</em></span>
            <span><b>UCCISIONI</b><em class="g-kills">0</em></span>
            <span><b>TEMPO</b><em class="g-clock">0:00</em></span>
          </div>
        </div>
        <div class="g-feed"></div>
        <div class="g-vitals">
          <div class="g-bar g-shield"><div></div><span>0</span></div>
          <div class="g-bar g-health"><div></div><span>100</span></div>
        </div>
        <div class="g-zone"><b></b><span></span></div>
        <div class="g-hurt"></div>
        <div class="g-spec"></div>
        <div class="g-prompt">Clicca per entrare in battaglia</div>
        <div class="g-vignette"></div>
        <div class="g-fps"></div>
      </div>`,
    );
    const q = <T extends Element>(s: string) => parent.querySelector(s) as T;
    this.el = q('.ghud');
    this.hpBar = q('.g-health > div');
    this.hpText = q('.g-health > span');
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
          if (t.seaLevel !== undefined && h < t.seaLevel) [r, gg, b] = [52, 78, 88];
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
    const labels: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SO', 270: 'O', 315: 'NO' };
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
    d.innerHTML = text;
    this.feed.prepend(d);
    setTimeout(() => d.classList.add('out'), 4500);
    setTimeout(() => d.remove(), 5200);
    while (this.feed.children.length > 5) this.feed.lastElementChild?.remove();
  }

  /** Svuota il registro delle uccisioni (cambio di modalità). */
  clearFeed(): void {
    this.feed.innerHTML = '';
  }

  /** Invito a cliccare (la partita è iniziata ma il mouse non è ancora "catturato"). */
  setPrompt(show: boolean): void {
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

  update(dt: number, s: { spectating?: string | null; mates?: { x: number; z: number; name: string }[]; x: number; z: number; yaw: number; health: number; shield: number; kills: number; alive: number | null; time: number; showFps: boolean }): void {
    // vita e scudo
    this.hpBar.style.width = `${Math.max(0, s.health)}%`;
    this.hpText.textContent = String(Math.ceil(s.health));
    (this.hpBar.parentElement!.parentElement as HTMLElement).dataset.hp = String(Math.ceil(s.health));
    this.hpBar.parentElement!.classList.toggle('low', s.health < 30);
    this.shBar.style.width = `${Math.max(0, s.shield)}%`;
    this.shText.textContent = String(Math.ceil(s.shield));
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
      (this.zoneEl.firstElementChild as HTMLElement).textContent = out ? 'Sei fuori dalla zona' : z.stage === 'shrink' ? 'La zona si restringe' : z.stage === 'closed' ? 'Zona chiusa' : 'Prossima zona tra';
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
    if (s.spectating) this.spec.innerHTML = `Sei stato eliminato · segui <b>${s.spectating.replace(/[<>&]/g, '')}</b>`;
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
