/**
 * Menu del gioco (stile sparatutto militare moderno, grafica originale).
 *
 *  ┌ ULTIMO FRONTE   GIOCA  SOLDATO  ARMERIA  IMPOSTAZIONI  CLASSIFICA        [scheda giocatore] ┐
 *  │  schede delle modalità con immagini                                 soldato 3D (a destra) │
 *  └ tasti: ESC indietro · INVIO avvia                                              versione     ┘
 *
 * In partita, Esc apre il menu di pausa (con le impostazioni).
 * Lo sfondo è la mappa vera vista da una telecamera che gira lentamente.
 */
import './theme.css';
import './menu.css';
import type { Difficulty } from '@uf/shared';
import type { Faction } from './lobby';
import { logoHtml } from './logo';
import type { loadSettings } from './tuning';

type Settings = ReturnType<typeof loadSettings>;
export type MenuTab = 'gioca' | 'soldato' | 'impostazioni' | 'classifica' | 'crediti';
type SettingsTab = 'controlli' | 'audio' | 'grafica' | 'comandi';

export interface MenuActions {
  play(mode: 'poligono' | 'br' | 'lan'): void;
  resume(): void;
  quitToMenu(): void;
  openArsenal(): void;
  faction(f: Faction): void;
  changed(kind: 'graphics' | 'audio' | 'controls' | 'profile'): void;
}

const FACTIONS: { id: Faction; name: string; desc: string; color: string }[] = [
  { id: 'us', name: 'Stati Uniti', desc: 'Elmetto M1, uniforme verde oliva, ghette di tela', color: '#7d7650' },
  { id: 'de', name: 'Germania', desc: 'Elmetto Stahlhelm, uniforme grigio-verde, stivali alti', color: '#6a7060' },
  { id: 'ru', name: 'Unione Sovietica', desc: 'Elmetto SSh-40, uniforme kaki, cappotto a tracolla', color: '#9c8f60' },
];

const CONTROLS: [string, string][] = [
  ['W A S D', 'Muoversi'], ['Spazio', 'Salto (tenuto: salto continuo)'], ['Shift / C', 'Accovacciarsi · correndo: scivolata'],
  ['Mouse sinistro', 'Sparare'], ['Mouse destro', 'Mirare'], ['R', 'Ricaricare'], ['1 · 2 · Q · rotellina', 'Cambiare arma'],
  ['B', 'Armeria'], ['Esc', 'Pausa'], ['K', 'Torna al punto di partenza'],
];

interface ModeTile {
  id: 'poligono' | 'br' | 'lan' | 'storia';
  title: string;
  sub: string;
  info: string;
  locked?: string;
}
const DIFFS: { id: Difficulty; name: string; desc: string }[] = [
  { id: 'recluta', name: 'Recluta', desc: 'Reagiscono lenti e mirano male: per imparare' },
  { id: 'veterano', name: 'Veterano', desc: 'Avversari credibili' },
  { id: 'eroe', name: 'Eroe', desc: 'Reazioni rapide, mira precisa, compensano il rinculo' },
];

const MODES: ModeTile[] = [
  { id: 'poligono', title: 'Poligono', sub: 'Allenamento libero', info: 'Tutta la mappa · 40 armi · bersagli di prova' },
  { id: 'br', title: 'Battle royale', sub: '12 soldati · ultimo in piedi', info: 'Zona che si restringe · 11 bot' },
  { id: 'lan', title: 'Multiplayer LAN', sub: 'Con gli amici sulla stessa rete', info: 'Fino a 12 · i posti liberi ai bot' },
  { id: 'storia', title: 'Campagna', sub: 'Dallo sbarco all’entroterra', info: '5 missioni · sottotitoli · salvataggi', locked: 'Tappa 9' },
];

export class Menu {
  private readonly root: HTMLDivElement;
  screen: 'menu' | 'pause' | 'none' = 'menu';
  tab: MenuTab = 'gioca';
  private pauseTab: 'pausa' | 'impostazioni' = 'pausa';
  private settingsTab: SettingsTab = 'controlli';
  private images: Partial<Record<ModeTile['id'], string>> = {};

  constructor(
    parent: HTMLElement,
    private readonly s: Settings,
    private readonly act: MenuActions,
  ) {
    this.root = document.createElement('div');
    parent.appendChild(this.root);
    window.addEventListener('keydown', (e) => {
      if (this.screen === 'menu' && e.code === 'Enter' && this.tab === 'gioca') this.act.play('poligono');
    });
    this.render();
  }

  get visible(): boolean {
    return this.screen !== 'none';
  }

  setTileImages(img: Partial<Record<ModeTile['id'], string>>): void {
    this.images = img;
    this.render();
  }

  showMenu(tab: MenuTab = this.tab): void {
    this.screen = 'menu';
    this.tab = tab;
    this.render();
  }

  showPause(): void {
    this.screen = 'pause';
    this.pauseTab = 'pausa';
    this.render();
  }

  hide(): void {
    this.screen = 'none';
    this.render();
  }

  // ------------------------------------------------------------------ disegno

  private render(): void {
    const r = this.root;
    r.className = `uf-menu ${this.screen}`;
    if (this.screen === 'none') {
      r.innerHTML = '';
      return;
    }
    if (this.screen === 'pause') {
      r.innerHTML = `
        <div class="pause-wrap">
          <div class="pause-title"><small>Partita in corso</small>Pausa</div>
          ${this.pauseTab === 'pausa'
            ? `<nav class="list">
                ${this.item('Riprendi', 'resume', 'Torna a combattere')}
                ${this.item('Armeria', 'arsenal', 'Cambia le armi')}
                ${this.item('Impostazioni', 'pause-settings', 'Mouse, audio, grafica')}
                ${this.item('Abbandona', 'quit', 'Torna al menu principale')}
              </nav>`
            : `<div class="sheet">${this.settingsHtml()}</div>`}
        </div>
        ${this.footer(this.pauseTab === 'pausa' ? [['Esc', 'Riprendi']] : [['Esc', 'Indietro']])}`;
      this.bind();
      return;
    }
    const tabs: [MenuTab, string][] = [['gioca', 'Gioca'], ['soldato', 'Soldato'], ['impostazioni', 'Impostazioni'], ['classifica', 'Classifica'], ['crediti', 'Crediti']];
    const faction = FACTIONS.find((f) => f.id === this.s.profile.faction)!;
    r.innerHTML = `
      <header class="topbar">
        ${logoHtml(42)}
        <nav class="tabs">
          ${tabs.map(([id, label]) => `<button class="tab ${this.tab === id ? 'on' : ''}" data-tab="${id}">${label}</button>`).join('')}
          <button class="tab" data-a="arsenal">Armeria</button>
        </nav>
        <div class="player">
          <div class="p-emblem" style="--fc:${faction.color}"></div>
          <div class="p-text"><b>${esc(this.s.profile.name)}</b><small>${faction.name} · livello 1</small></div>
        </div>
      </header>
      <main class="page page-${this.tab}">${this.page()}</main>
      ${this.footer(this.tab === 'gioca' ? [['Invio', 'Avvia poligono'], ['B', 'Armeria']] : [['Esc', 'Indietro']])}`;
    this.bind();
  }

  private footer(keys: [string, string][]): string {
    return `<footer class="bottombar">
      <div class="keys">${keys.map(([k, l]) => `<span><i class="kbd">${k}</i>${l}</span>`).join('')}</div>
      <div class="ver">Ultimo Fronte · versione di sviluppo · Normandia, giugno 1944</div>
    </footer>`;
  }

  private item(label: string, action: string, sub: string): string {
    return `<button class="li" data-a="${action}"><b>${label}</b><small>${sub}</small></button>`;
  }

  private page(): string {
    switch (this.tab) {
      case 'gioca':
        return `
          <div class="hero">
            <div class="kicker">Normandia · 6 giugno 1944</div>
            <h1>Ultimo<br><em>Fronte</em></h1>
          </div>
          <div class="tiles">
            ${MODES.map(
              (m) => `
              <button class="tile ${m.locked ? 'locked' : ''} ${m.id === 'poligono' ? 'big' : ''}" data-mode="${m.id}" ${m.locked ? 'disabled' : ''}
                style="${this.images[m.id] ? `--img:url(${this.images[m.id]})` : ''}">
                <span class="t-img"></span>
                <span class="t-body">
                  <small>${m.sub}</small>
                  <b>${m.title}</b>
                  <em>${m.info}</em>
                  ${m.id === 'br' ? `<span class="t-diff">${DIFFS.map((d) => `<i data-diff="${d.id}" class="${this.s.profile.difficulty === d.id ? 'on' : ''}" title="${d.desc}">${d.name}</i>`).join('')}</span>` : ''}
                </span>
                ${m.locked ? `<span class="t-lock">In arrivo · ${m.locked}</span>` : '<span class="t-go">Avvia</span>'}
              </button>`,
            ).join('')}
          </div>`;
      case 'soldato':
        return `
          <section class="col">
            <h2>Soldato</h2>
            <label class="field"><span>Nome in battaglia</span><input class="m-name" maxlength="16" value="${esc(this.s.profile.name)}"></label>
            <h3>Fazione</h3>
            <div class="factions">
              ${FACTIONS.map(
                (f) => `<button class="faction ${this.s.profile.faction === f.id ? 'on' : ''}" data-f="${f.id}" style="--fc:${f.color}">
                  <i></i><b>${f.name}</b><small>${f.desc}</small></button>`,
              ).join('')}
            </div>
            <p class="hint">Trascina il soldato per ruotarlo.</p>
          </section>`;
      case 'impostazioni':
        return `<section class="col wide">${this.settingsHtml()}</section>`;
      case 'classifica':
        return `<section class="col wide">
          <h2>Classifica</h2>
          <table class="board"><thead><tr><th>#</th><th>Soldato</th><th>Partite</th><th>Vittorie</th><th>Uccisioni</th><th>Punti</th></tr></thead>
          <tbody><tr><td colspan="6" class="empty">La classifica arriva con il server e gli account (tappa 7).</td></tr></tbody></table>
        </section>`;
      case 'crediti':
        return `<section class="col wide credits">
          <h2>Crediti</h2>
          <p><b>Ultimo Fronte</b> — gioco originale. Soldati, elmetti, mappe, texture e cielo generati con gli script Blender del progetto.</p>
          <p><b>Armi</b> — Quaternius, Ultimate Gun Pack (CC0).</p>
          <p><b>Effetti sonori</b> — spari, armamento e passi da Pixabay (licenza Pixabay), più i suoni sintetizzati dal gioco.</p>
          <p><b>Tecnologia</b> — Three.js, Rapier, Vite, TypeScript, Blender.</p>
        </section>`;
    }
  }

  private settingsHtml(): string {
    const tabs: SettingsTab[] = ['controlli', 'audio', 'grafica', 'comandi'];
    return `
      <h2>Impostazioni</h2>
      <div class="subtabs">${tabs.map((t) => `<button class="${this.settingsTab === t ? 'on' : ''}" data-st="${t}">${t}</button>`).join('')}</div>
      <div class="opts">${this.settingsBody()}</div>`;
  }

  private slider(label: string, obj: object, key: string, min: number, max: number, step: number, kind: Parameters<MenuActions['changed']>[0], fmt: (v: number) => string): string {
    const v = (obj as Record<string, number>)[key]!;
    const pct = ((v - min) / (max - min)) * 100;
    return `<div class="opt"><label>${label}</label>
      <input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-k="${key}" data-kind="${kind}" style="--p:${pct}%">
      <output>${fmt(v)}</output></div>`;
  }

  private toggle(label: string, obj: object, key: string, kind: Parameters<MenuActions['changed']>[0]): string {
    const on = (obj as Record<string, boolean>)[key];
    return `<div class="opt"><label>${label}</label><button class="tg ${on ? 'on' : ''}" data-tk="${key}" data-kind="${kind}"><i></i></button><output>${on ? 'Sì' : 'No'}</output></div>`;
  }

  private settingsBody(): string {
    const s = this.s;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    switch (this.settingsTab) {
      case 'controlli':
        return [
          this.slider('Sensibilità del mouse', s.input, 'sensitivity', 0.0004, 0.006, 0.0001, 'controls', (v) => (v * 1000).toFixed(1)),
          this.slider('Sensibilità mirando', s.input, 'aimSensitivityMul', 0.3, 1.5, 0.05, 'controls', (v) => (v === 1 ? '1.00 · come lo zoom' : v.toFixed(2))),
          this.slider('Campo visivo', s.view, 'fov', 70, 110, 1, 'controls', (v) => `${v}°`),
          this.slider('Movimento della visuale', s.view, 'cameraMotion', 0, 1.5, 0.05, 'controls', (v) => (v === 0 ? 'spento' : `${Math.round(v * 100)}%`)),
          this.toggle('Inverti asse verticale', s.input, 'invertY', 'controls'),
        ].join('');
      case 'audio':
        return [
          this.slider('Musica', s.audio, 'musicVolume', 0, 1, 0.01, 'audio', pct),
          this.slider('Effetti: spari, passi', s.audio, 'sfxVolume', 0, 1, 0.01, 'audio', pct),
          this.slider('Battaglia in sottofondo', s.audio, 'ambienceVolume', 0, 1, 0.01, 'audio', pct),
        ].join('');
      case 'grafica':
        return `<div class="opt"><label>Qualità</label><div class="seg">${(['basso', 'medio', 'alto'] as const)
          .map((p) => `<button class="${s.graphics.preset === p ? 'on' : ''}" data-preset="${p}">${p}</button>`)
          .join('')}</div><output></output></div>
          <p class="note">Basso: niente occlusione e bagliore. Medio: consigliato (60 FPS). Alto: per schede video potenti.</p>
          ${this.toggle('Mostra FPS', s.graphics, 'showFps', 'graphics')}`;
      case 'comandi':
        return `<table class="keys-table">${CONTROLS.map(([k, d]) => `<tr><td><i class="kbd">${k}</i></td><td>${d}</td></tr>`).join('')}</table>`;
    }
  }

  // ------------------------------------------------------------------ eventi

  private bind(): void {
    const r = this.root;
    const fmtFor = (key: string, kind: string, v: number) =>
      key === 'sensitivity' ? (v * 1000).toFixed(1) : key === 'fov' ? `${v}°` : key === 'cameraMotion' ? (v === 0 ? 'spento' : `${Math.round(v * 100)}%`) : kind === 'audio' ? `${Math.round(v * 100)}%` : v === 1 ? '1.00 · come lo zoom' : v.toFixed(2);
    r.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => (b.onclick = () => this.showMenu(b.dataset.tab as MenuTab)));
    r.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => (b.onclick = () => this.act.play(b.dataset.mode === 'br' ? 'br' : b.dataset.mode === 'lan' ? 'lan' : 'poligono')));
    r.querySelectorAll<HTMLElement>('[data-diff]').forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        this.s.profile.difficulty = el.dataset.diff as Difficulty;
        this.act.changed('profile');
        this.render();
      };
    });
    r.querySelectorAll<HTMLButtonElement>('[data-a]').forEach((b) => {
      b.onclick = () => {
        const a = b.dataset.a!;
        if (a === 'resume') this.act.resume();
        else if (a === 'quit') this.act.quitToMenu();
        else if (a === 'arsenal') this.act.openArsenal();
        else if (a === 'pause-settings') {
          this.pauseTab = 'impostazioni';
          this.render();
        }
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
      name.onkeydown = (e) => e.stopPropagation();
      name.onchange = () => {
        this.s.profile.name = name.value.trim().slice(0, 16) || 'Soldato';
        this.act.changed('profile');
        this.render();
      };
    }
    r.querySelectorAll<HTMLButtonElement>('[data-st]').forEach((b) => {
      b.onclick = () => {
        this.settingsTab = b.dataset.st as SettingsTab;
        this.render();
      };
    });
    const objFor = (kind: string, key: string): Record<string, unknown> =>
      (kind === 'audio' ? this.s.audio : kind === 'graphics' ? this.s.graphics : key === 'fov' || key === 'cameraMotion' ? this.s.view : this.s.input) as never;
    r.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((inp) => {
      inp.oninput = () => {
        const key = inp.dataset.k!;
        const kind = inp.dataset.kind as Parameters<MenuActions['changed']>[0];
        const v = Number(inp.value);
        objFor(kind, key)[key] = v;
        inp.style.setProperty('--p', `${((v - Number(inp.min)) / (Number(inp.max) - Number(inp.min))) * 100}%`);
        inp.parentElement!.querySelector('output')!.textContent = fmtFor(key, kind, v);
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

  /** Esc: nella pausa torna indietro di un livello. Ritorna true se l'ha gestito. */
  back(): boolean {
    if (this.screen === 'pause' && this.pauseTab === 'impostazioni') {
      this.pauseTab = 'pausa';
      this.render();
      return true;
    }
    if (this.screen === 'menu' && this.tab !== 'gioca') {
      this.showMenu('gioca');
      return true;
    }
    return false;
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
