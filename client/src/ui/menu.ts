/**
 * Menu del gioco: schermata principale (con il soldato 3D a destra), modalità,
 * impostazioni, classifica, crediti e menu di pausa.
 * Tutto in HTML/CSS sopra il gioco; lo sfondo è la mappa vera vista da una telecamera "cinematografica".
 */
import './menu.css';
import type { Faction } from './lobby';
import type { loadSettings } from './tuning';

type Settings = ReturnType<typeof loadSettings>;
type Screen = 'home' | 'modes' | 'settings' | 'leaderboard' | 'credits' | 'pause' | 'none';

export interface MenuActions {
  play(): void;
  resume(): void;
  quitToMenu(): void;
  openArsenal(): void;
  faction(f: Faction): void;
  /** qualcosa è cambiato nelle impostazioni ('graphics' richiede di ricreare gli effetti) */
  changed(kind: 'graphics' | 'audio' | 'controls' | 'profile'): void;
}

const FACTIONS: { id: Faction; name: string; desc: string; color: string }[] = [
  { id: 'us', name: 'Stati Uniti', desc: 'Elmetto M1 · uniforme verde oliva', color: '#6f6a4a' },
  { id: 'de', name: 'Germania', desc: 'Elmetto Stahlhelm · uniforme grigio-verde', color: '#5d6352' },
  { id: 'ru', name: 'Unione Sovietica', desc: 'Elmetto SSh-40 · uniforme kaki', color: '#8e8257' },
];

const CONTROLS: [string, string][] = [
  ['W A S D', 'muoversi'], ['Spazio', 'salto (tenuto: salto continuo)'], ['Shift / C', 'accovacciarsi · correndo: scivolata'],
  ['Tasto sinistro', 'sparare'], ['Tasto destro', 'mirare'], ['R', 'ricaricare'], ['1 / 2 · rotellina · Q', 'cambiare arma'],
  ['B', 'arsenale'], ['Esc', 'pausa'], ['K', 'torna al punto di partenza'],
];

export class Menu {
  private readonly root: HTMLDivElement;
  screen: Screen = 'home';
  private settingsTab: 'controlli' | 'audio' | 'grafica' | 'comandi' = 'controlli';
  private from: Screen = 'home';

  constructor(
    parent: HTMLElement,
    private readonly s: Settings,
    private readonly act: MenuActions,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'menu';
    parent.appendChild(this.root);
    this.render();
  }

  get visible(): boolean {
    return this.screen !== 'none';
  }

  show(screen: Screen): void {
    if (screen === 'settings') this.from = this.screen === 'settings' ? this.from : this.screen;
    this.screen = screen;
    this.render();
  }

  private btn(label: string, action: string, cls = '', disabled = false): string {
    return `<button class="mbtn ${cls}" data-a="${action}" ${disabled ? 'disabled' : ''}><span>${label}</span></button>`;
  }

  private render(): void {
    const r = this.root;
    r.className = `menu screen-${this.screen}`;
    if (this.screen === 'none') {
      r.innerHTML = '';
      return;
    }
    const s = this.s;
    let html = '';
    if (this.screen === 'home') {
      html = `
        <div class="m-left">
          <div class="logo"><span class="l1">Ultimo</span><span class="l2">Fronte</span><span class="l3">Normandia · giugno 1944</span></div>
          <nav class="m-nav">
            ${this.btn('Gioca', 'play', 'primary')}
            ${this.btn('Modalità', 'modes')}
            ${this.btn('Arsenale', 'arsenal')}
            ${this.btn('Impostazioni', 'settings')}
            ${this.btn('Classifica', 'leaderboard')}
            ${this.btn('Crediti', 'credits')}
          </nav>
          <div class="m-profile">
            <label>Nome</label><input class="m-name" maxlength="16" value="${escapeHtml(s.profile.name)}">
          </div>
        </div>
        <div class="m-right">
          <div class="m-faction-title">Scegli la fazione</div>
          <div class="m-factions">
            ${FACTIONS.map((f) => `<button class="fcard ${s.profile.faction === f.id ? 'on' : ''}" data-f="${f.id}" style="--fc:${f.color}"><b>${f.name}</b><small>${f.desc}</small></button>`).join('')}
          </div>
          <div class="m-hint">Trascina per ruotare il soldato</div>
        </div>
        <div class="m-footer">Versione di sviluppo · tappa 6 · la musica e gli effetti si attivano al primo clic</div>`;
    } else if (this.screen === 'modes') {
      html = `
        <div class="panel-wide">
          <h2>Modalità</h2>
          <div class="modes">
            <button class="mode" data-a="play"><b>Poligono libero</b><small>Tutta la mappa, tutte le armi, bersagli di prova. Per allenarsi con movimento e mira.</small><em>Disponibile</em></button>
            <button class="mode" disabled><b>Battle royale</b><small>12 soldati, la zona si restringe, vince l'ultimo rimasto. Bot con tre difficoltà.</small><em>Tappa 5</em></button>
            <button class="mode" disabled><b>Storia</b><small>Dallo sbarco in Normandia all'entroterra: cinque missioni con sottotitoli e salvataggi.</small><em>Tappa 9</em></button>
          </div>
          ${this.btn('Indietro', 'home', 'back')}
        </div>`;
    } else if (this.screen === 'settings') {
      html = `
        <div class="panel-wide">
          <h2>Impostazioni</h2>
          <div class="tabs">${(['controlli', 'audio', 'grafica', 'comandi'] as const).map((t) => `<button class="tab ${this.settingsTab === t ? 'on' : ''}" data-t="${t}">${t}</button>`).join('')}</div>
          <div class="opts">${this.settingsBody()}</div>
          ${this.btn('Indietro', 'back', 'back')}
        </div>`;
    } else if (this.screen === 'leaderboard') {
      html = `
        <div class="panel-wide">
          <h2>Classifica</h2>
          <table class="board"><thead><tr><th>#</th><th>Soldato</th><th>Vittorie</th><th>Uccisioni</th><th>Punti</th></tr></thead>
          <tbody><tr><td colspan="5" class="empty">La classifica arriva con il server e gli account (tappa 7).</td></tr></tbody></table>
          ${this.btn('Indietro', 'home', 'back')}
        </div>`;
    } else if (this.screen === 'credits') {
      html = `
        <div class="panel-wide credits">
          <h2>Crediti</h2>
          <p><b>Ultimo Fronte</b> — gioco originale. Soldati, elmetti, mappe, texture e cielo generati con script Blender del progetto.</p>
          <p><b>Armi:</b> Quaternius, Ultimate Gun Pack (CC0).</p>
          <p><b>Effetti sonori:</b> spari, armamento e passi da Pixabay (licenza Pixabay) + suoni sintetizzati dal gioco.</p>
          <p><b>Librerie:</b> Three.js, Rapier, Vite, TypeScript.</p>
          ${this.btn('Indietro', 'home', 'back')}
        </div>`;
    } else if (this.screen === 'pause') {
      html = `
        <div class="pause">
          <div class="logo small"><span class="l2">Pausa</span></div>
          <nav class="m-nav">
            ${this.btn('Riprendi', 'resume', 'primary')}
            ${this.btn('Arsenale', 'arsenal')}
            ${this.btn('Impostazioni', 'settings')}
            ${this.btn('Torna al menu', 'quit')}
          </nav>
        </div>`;
    }
    r.innerHTML = html;
    this.bind();
  }

  private slider(label: string, obj: Record<string, number>, key: string, min: number, max: number, step: number, kind: Parameters<MenuActions['changed']>[0], fmt = (v: number) => v.toFixed(2)): string {
    const v = obj[key]!;
    const pct = ((v - min) / (max - min)) * 100;
    return `<div class="opt"><label>${label}</label><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-k="${key}" data-kind="${kind}" style="--p:${pct}%"><span class="val">${fmt(v)}</span></div>`;
  }

  private toggle(label: string, obj: Record<string, boolean>, key: string, kind: Parameters<MenuActions['changed']>[0]): string {
    return `<div class="opt"><label>${label}</label><button class="tg ${obj[key] ? 'on' : ''}" data-tk="${key}" data-kind="${kind}"><i></i></button><span class="val">${obj[key] ? 'sì' : 'no'}</span></div>`;
  }

  private settingsBody(): string {
    const s = this.s;
    switch (this.settingsTab) {
      case 'controlli':
        return [
          this.slider('Sensibilità del mouse', s.input as never, 'sensitivity', 0.0004, 0.006, 0.0001, 'controls', (v) => (v * 1000).toFixed(1)),
          this.slider('Sensibilità mirando (1 = come lo zoom)', s.input as never, 'aimSensitivityMul', 0.3, 1.5, 0.05, 'controls'),
          this.slider('Campo visivo', s.view as never, 'fov', 70, 110, 1, 'controls', (v) => `${v}°`),
          this.toggle('Inverti asse verticale', s.input as never, 'invertY', 'controls'),
        ].join('');
      case 'audio':
        return [
          this.slider('Musica', s.audio as never, 'musicVolume', 0, 1, 0.01, 'audio', (v) => `${Math.round(v * 100)}%`),
          this.slider('Effetti (spari, passi)', s.audio as never, 'sfxVolume', 0, 1, 0.01, 'audio', (v) => `${Math.round(v * 100)}%`),
          this.slider('Battaglia in sottofondo', s.audio as never, 'ambienceVolume', 0, 1, 0.01, 'audio', (v) => `${Math.round(v * 100)}%`),
        ].join('');
      case 'grafica':
        return `<div class="opt"><label>Qualità</label><div class="seg">${(['basso', 'medio', 'alto'] as const)
          .map((p) => `<button class="${s.graphics.preset === p ? 'on' : ''}" data-preset="${p}">${p}</button>`)
          .join('')}</div><span class="val"></span></div>
          <p class="note">Basso: niente occlusione e bagliore, ombre leggere. Medio: consigliato (60 FPS). Alto: per schede video potenti.</p>
          ${this.toggle('Mostra FPS', s.graphics as never, 'showFps', 'graphics')}`;
      case 'comandi':
        return `<table class="keys">${CONTROLS.map(([k, d]) => `<tr><td>${k}</td><td>${d}</td></tr>`).join('')}</table>`;
    }
  }

  private bind(): void {
    const r = this.root;
    r.querySelectorAll<HTMLButtonElement>('[data-a]').forEach((b) => {
      b.onclick = () => {
        const a = b.dataset.a!;
        if (a === 'play') this.act.play();
        else if (a === 'resume') this.act.resume();
        else if (a === 'quit') this.act.quitToMenu();
        else if (a === 'arsenal') this.act.openArsenal();
        else if (a === 'back') this.show(this.from);
        else this.show(a as Screen);
      };
    });
    r.querySelectorAll<HTMLButtonElement>('[data-f]').forEach((b) => {
      b.onclick = () => {
        this.s.profile.faction = b.dataset.f as Faction;
        this.act.faction(this.s.profile.faction);
        this.act.changed('profile');
        this.render();
      };
    });
    const name = r.querySelector<HTMLInputElement>('.m-name');
    if (name) {
      name.onchange = () => {
        this.s.profile.name = name.value.trim().slice(0, 16) || 'Soldato';
        this.act.changed('profile');
      };
      name.onkeydown = (e) => e.stopPropagation();
    }
    r.querySelectorAll<HTMLButtonElement>('[data-t]').forEach((b) => {
      b.onclick = () => {
        this.settingsTab = b.dataset.t as typeof this.settingsTab;
        this.render();
      };
    });
    const objFor = (kind: string, key: string): Record<string, unknown> => {
      if (kind === 'audio') return this.s.audio as never;
      if (kind === 'graphics') return this.s.graphics as never;
      if (key === 'fov') return this.s.view as never;
      return this.s.input as never;
    };
    r.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((inp) => {
      inp.oninput = () => {
        const key = inp.dataset.k!;
        const kind = inp.dataset.kind as Parameters<MenuActions['changed']>[0];
        const obj = objFor(kind, key);
        obj[key] = Number(inp.value);
        const min = Number(inp.min), max = Number(inp.max);
        inp.style.setProperty('--p', `${((Number(inp.value) - min) / (max - min)) * 100}%`);
        const val = inp.parentElement!.querySelector('.val')!;
        val.textContent = key === 'sensitivity' ? (Number(inp.value) * 1000).toFixed(1) : key === 'fov' ? `${inp.value}°` : kind === 'audio' ? `${Math.round(Number(inp.value) * 100)}%` : Number(inp.value).toFixed(2);
        this.act.changed(kind);
      };
    });
    r.querySelectorAll<HTMLButtonElement>('[data-tk]').forEach((b) => {
      b.onclick = () => {
        const kind = b.dataset.kind as Parameters<MenuActions['changed']>[0];
        const obj = objFor(kind, b.dataset.tk!);
        obj[b.dataset.tk!] = !obj[b.dataset.tk!];
        this.act.changed(kind);
        this.render();
      };
    });
    r.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) => {
      b.onclick = () => {
        this.s.graphics.preset = b.dataset.preset as Settings['graphics']['preset'];
        this.act.changed('graphics');
        this.render();
      };
    });
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
