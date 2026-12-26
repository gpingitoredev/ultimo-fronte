/** Menu principale, profilo, preferenze e pausa. Lo sfondo è la mappa in tempo reale. */
import { STATIC_SITE } from '../asset';
import './theme.css';
import './menu.css';
import type { Difficulty } from '@uf/shared';
import type { Faction } from './lobby';
import { icon } from './icons';
import { logoHtml } from './logo';
import type { loadSettings } from './tuning';
import { decimal, lang, setLang, tr, type Lang } from '../i18n';

type Settings = ReturnType<typeof loadSettings>;
export type MenuTab = 'gioca' | 'soldato' | 'impostazioni' | 'classifica' | 'crediti';
type SettingsTab = 'controlli' | 'audio' | 'grafica' | 'comandi';

export interface MenuActions {
  play(mode: 'poligono' | 'br' | 'lan' | 'storia'): void;
  resume(): void;
  quitToMenu(): void;
  canEquip(): boolean;
  openArsenal(): void;
  faction(f: Faction): void;
  changed(kind: 'graphics' | 'audio' | 'controls' | 'profile'): void;
}

const FACTIONS: { id: Faction; name: string; desc: string; color: string }[] = [
  { id: 'us', name: tr('Stati Uniti'), desc: tr('Elmetto M1, uniforme verde oliva, ghette di tela'), color: '#7d7650' },
  { id: 'de', name: tr('Germania'), desc: tr('Elmetto Stahlhelm, uniforme grigio-verde, stivali alti'), color: '#6a7060' },
  { id: 'ru', name: tr('Unione Sovietica'), desc: tr('Elmetto SSh-40, uniforme kaki, cappotto a tracolla'), color: '#9c8f60' },
];

const CONTROLS: [string, string][] = [
  ['W A S D', tr('Muoversi')], [tr('Spazio'), tr('Salta, tieni premuto per ripetere')], ['Shift / C', tr('Accovacciati o scivola durante la corsa')],
  [tr('Mouse sinistro'), tr('Sparare')], [tr('Mouse destro'), tr('Mirare')], ['R', tr('Ricaricare')], [tr('1 · 2 · Q · rotellina'), tr('Cambiare arma')],
  ['E', tr('Raccogli oggetto o apri la cassa')], [tr('Avanti + Spazio'), tr('Scavalca una finestra aperta')],
  ['B', tr('Armeria')], ['Esc', tr('Pausa')], ['K', tr('Cambia punto di partenza nel poligono')],
];

interface ModeTile {
  id: 'poligono' | 'br' | 'lan' | 'storia';
  title: string;
  info: string;
  locked?: string;
}
const DIFFS: { id: Difficulty; name: string }[] = [
  { id: 'recluta', name: tr('Recluta') },
  { id: 'veterano', name: tr('Veterano') },
  { id: 'eroe', name: tr('Eroe') },
];

const MODES: ModeTile[] = [
  { id: 'poligono', title: tr('Poligono'), info: tr('Allenamento libero su tutta la mappa') },
  { id: 'br', title: 'Battle royale', info: tr('In solitaria contro 11 bot') },
  { id: 'lan', title: 'Multiplayer LAN', info: tr('Fino a 12 giocatori sulla stessa rete'), ...(STATIC_SITE ? { locked: tr('Solo in locale') } : {}) },
  { id: 'storia', title: tr('Campagna'), info: tr('Missione 1 · Dog Green') },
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
      if (!this.visible || e.repeat || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('.armory.open')) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (this.screen === 'menu' && this.tab === 'gioca') {
        if (e.code === 'Enter' && !(e.target instanceof Element && e.target.closest('button, a, select'))) this.act.play('poligono');
        if (e.code === 'KeyB') void this.act.openArsenal();
      }
    });
    this.render();
  }

  get visible(): boolean {
    return this.screen !== 'none';
  }

  setTileImages(img: Partial<Record<ModeTile['id'], string>>): void {
    this.images = img;
    // Le miniature arrivano in ritardo. Non ricreare gli elementi sotto il puntatore.
    this.root.querySelectorAll<HTMLElement>('[data-mode]').forEach((el) => {
      const url = img[el.dataset.mode as ModeTile['id']];
      if (url) el.style.setProperty('--img', `url("${url}")`);
    });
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
          <div class="pause-title"><small>Ultimo Fronte</small>${tr('Pausa')}</div>
          ${this.pauseTab === 'pausa'
            ? `<nav class="list">
                ${this.item(tr('Riprendi'), 'resume', tr('Continua la partita'))}
                ${this.act.canEquip() ? this.item(tr('Armeria'), 'arsenal', tr('Gestisci l’equipaggiamento')) : ''}
                ${this.item(tr('Impostazioni'), 'pause-settings', tr('Mouse, audio, grafica'))}
                ${this.item(tr('Esci dalla partita'), 'quit', tr('Torna al menu principale'))}
              </nav>`
            : `<div class="sheet"><button class="back" data-a="back">${icon('back')} ${tr('Pausa')}</button>${this.settingsHtml()}</div>`}
        </div>
        ${this.footer(this.pauseTab === 'pausa' ? [['Esc', tr('Riprendi')]] : [['Esc', tr('Indietro')]])}`;
      this.bind();
      return;
    }
    const tabs: [MenuTab, string][] = [['gioca', tr('Gioca')], ['soldato', tr('Soldato')], ['impostazioni', tr('Impostazioni')], ['classifica', tr('Classifica')], ['crediti', tr('Crediti')]];
    const faction = FACTIONS.find((f) => f.id === this.s.profile.faction)!;
    r.innerHTML = `
      <header class="topbar">
        ${logoHtml(42)}
        <nav class="tabs" aria-label="${tr('Menu principale')}">
          ${tabs.map(([id, label]) => `<button class="tab ${this.tab === id ? 'on' : ''}" data-tab="${id}" aria-current="${this.tab === id ? 'page' : 'false'}">${icon(id)}${label}</button>`).join('')}
          <button class="tab" data-a="arsenal">${icon('arsenal')}${tr('Armeria')}</button>
        </nav>
        <div class="langs" role="group" aria-label="${tr('Lingua')}">
          ${(['it', 'en'] as const).map((l) => `<button data-lang="${l}" aria-pressed="${lang === l}" title="${l === 'it' ? 'Italiano' : 'English'}">${l.toUpperCase()}</button>`).join('')}
        </div>
        <button class="player" data-tab="soldato" title="${tr('Modifica profilo')}">
          <div class="p-emblem" style="--fc:${faction.color}">${icon('rank')}</div>
          <div class="p-text"><b>${esc(this.s.profile.name)}</b><small>${faction.name} · ${tr('Liv. 1')}</small></div>
        </button>
      </header>
      <main class="page page-${this.tab}">${this.page()}</main>
      ${this.footer(this.tab === 'gioca' ? [[tr('Invio'), tr('Avvia poligono')], ['B', tr('Armeria')]] : [['Esc', tr('Indietro')]])}`;
    this.bind();
  }

  private footer(keys: [string, string][]): string {
    return `<footer class="bottombar">
      <div class="keys">${keys.map(([k, l]) => `<span><i class="kbd">${k}</i>${l}</span>`).join('')}</div>
      ${this.screen === 'menu' && this.tab === 'gioca'
        ? `<div style="display:flex;gap:14px">${import.meta.env.DEV ? `<a class="coast-link" href="/src/costa/">${icon('waves')} ${tr('Esplora la costa')} ${icon('arrow')}</a>` : ''}
          <a class="coast-link" href="${import.meta.env.BASE_URL}quattroventi.html">${tr('Prova Quattroventi, l’altro gioco')} ${icon('arrow')}</a></div>`
        : '<span class="ver">Ultimo Fronte</span>'}
    </footer>`;
  }

  private item(label: string, action: string, sub: string): string {
    const glyph = action === 'resume' ? 'gioca' : action === 'quit' ? 'quit' : action === 'arsenal' ? 'arsenal' : 'impostazioni';
    return `<button class="li" data-a="${action}">${icon(glyph)}<span><b>${label}</b><small>${sub}</small></span>${icon('arrow')}</button>`;
  }

  private page(): string {
    switch (this.tab) {
      case 'gioca':
        return `
          <div class="play-stack">
            <div class="hero">
              <div class="kicker">${icon('pin')} ${tr('Normandia')} <span></span> ${tr('6 giugno 1944')}</div>
              <h1>Ultimo <em>Fronte</em></h1>
            </div>
            <div class="tiles">
              ${MODES.map(m => `
                <div class="mode mode-${m.id}">
                  <button class="tile" data-mode="${m.id}" ${m.locked ? 'disabled' : ''}
                    style="${this.images[m.id] ? `--img:url(${this.images[m.id]})` : ''}">
                    <span class="t-img"></span>
                    <span class="t-body"><b>${m.title}</b><small>${m.info}</small></span>
                    <span class="t-go">${m.locked ? `${icon('lock')}${m.locked}` : icon('arrow')}</span>
                  </button>
                  ${m.id === 'br' ? `<div class="t-diff" role="group" aria-label="${tr('Difficoltà dei bot')}">
                    ${DIFFS.map(d => `<button data-diff="${d.id}" aria-pressed="${this.s.profile.difficulty === d.id}">${d.name}</button>`).join('')}
                  </div>` : ''}
                </div>`).join('')}
            </div>
          </div>
          <div class="rotate-hint">${icon('turn')} ${tr('Trascina per ruotare il soldato')}</div>`;
      case 'soldato':
        return `
          <section class="col">
            <h2>${tr('Soldato')}</h2>
            <label class="field"><span>${tr('Nome giocatore')}</span><input class="m-name" maxlength="16" value="${esc(this.s.profile.name)}"></label>
            <h3>${tr('Fazione')}</h3>
            <div class="factions">
              ${FACTIONS.map(
                (f) => `<button class="faction ${this.s.profile.faction === f.id ? 'on' : ''}" data-f="${f.id}" aria-pressed="${this.s.profile.faction === f.id}" style="--fc:${f.color}">
                  <i>${icon('check')}</i><b>${f.name}</b><small>${f.desc}</small></button>`,
              ).join('')}
            </div>
            <p class="hint">${tr('Trascina il soldato per ruotarlo.')}</p>
          </section>`;
      case 'impostazioni':
        return `<section class="col wide">${this.settingsHtml()}</section>`;
      case 'classifica':
        return `<section class="col wide">
          <h2>${tr('Classifica')}</h2>
          <table class="board"><thead><tr><th>#</th>${[tr('Soldato'), 'Partite', 'Vittorie', 'Uccisioni', 'Punti'].map((x) => `<th>${tr(x)}</th>`).join('')}</tr></thead>
          <tbody><tr><td colspan="6" class="empty">${tr('La classifica online sarà disponibile in un prossimo aggiornamento.')}</td></tr></tbody></table>
        </section>`;
      case 'crediti':
        return `<section class="col wide credits">
          <h2>${tr('Crediti')}</h2>
          <p><b>Ultimo Fronte</b> — ${tr('gioco originale. Soldati, elmetti, mappe, texture e cielo generati con gli script Blender del progetto.')}</p>
          <p><b>${tr('Armi')}</b> — ${tr('Serie 44 originale del progetto; le altre 40 sono di Quaternius, Ultimate Gun Pack (CC0).')}</p>
          <p><b>${tr('Effetti sonori')}</b> — ${tr('spari, armamento e passi da registrazioni di Pixabay (licenza Pixabay); vento, mare e schizzi generati dal gioco.')}</p>
          <p><b>${tr('Tecnologia')}</b> — Three.js, Rapier, Vite, TypeScript, Blender.</p>
        </section>`;
    }
  }

  private settingsHtml(): string {
    const tabs: SettingsTab[] = ['controlli', 'audio', 'grafica', 'comandi'];
    return `
      <h2>${tr('Impostazioni')}</h2>
      <div class="subtabs">${tabs.map((t) => `<button class="${this.settingsTab === t ? 'on' : ''}" data-st="${t}" aria-pressed="${this.settingsTab === t}">${tr(t)}</button>`).join('')}</div>
      <div class="opts">${this.settingsBody()}</div>`;
  }

  private slider(label: string, obj: object, key: string, min: number, max: number, step: number, kind: Parameters<MenuActions['changed']>[0], fmt: (v: number) => string): string {
    const v = (obj as Record<string, number>)[key]!;
    const pct = ((v - min) / (max - min)) * 100;
    return `<div class="opt"><label for="uf-${key}">${label}</label>
      <input id="uf-${key}" type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-k="${key}" data-kind="${kind}" style="--p:${pct}%">
      <output>${fmt(v)}</output></div>`;
  }

  private toggle(label: string, obj: object, key: string, kind: Parameters<MenuActions['changed']>[0]): string {
    const on = (obj as Record<string, boolean>)[key];
    return `<div class="opt"><label>${label}</label><button class="tg ${on ? 'on' : ''}" role="switch" aria-label="${label}" aria-checked="${on}" data-tk="${key}" data-kind="${kind}"><i></i></button><output>${on ? tr('Sì') : tr('No')}</output></div>`;
  }

  private settingsBody(): string {
    const s = this.s;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    switch (this.settingsTab) {
      case 'controlli':
        return [
          this.slider(tr('Sensibilità del mouse'), s.input, 'sensitivity', 0.0004, 0.006, 0.0001, 'controls', (v) => decimal((v * 1000).toFixed(1))),
          this.slider(tr('Sensibilità in mira'), s.input, 'aimSensitivityMul', 0.3, 1.5, 0.05, 'controls', (v) => (decimal(v.toFixed(2)) + '×')),
          this.slider(tr('Mira assistita'), s.input, 'aimAssist', 0, 1, 0.05, 'controls', (v) => (v === 0 ? tr('spenta') : pct(v))),
          this.slider(tr('Campo visivo'), s.view, 'fov', 70, 110, 1, 'controls', (v) => `${v}°`),
          this.slider(tr('Movimento della visuale'), s.view, 'cameraMotion', 0, 1.5, 0.05, 'controls', (v) => (v === 0 ? tr('spento') : `${Math.round(v * 100)}%`)),
          this.toggle(tr('Inverti asse verticale'), s.input, 'invertY', 'controls'),
        ].join('');
      case 'audio':
        return [
          this.slider(tr('Musica'), s.audio, 'musicVolume', 0, 1, 0.01, 'audio', pct),
          this.slider(tr('Effetti sonori'), s.audio, 'sfxVolume', 0, 1, 0.01, 'audio', pct),
          this.slider(tr('Suoni ambientali'), s.audio, 'ambienceVolume', 0, 1, 0.01, 'audio', pct),
        ].join('');
      case 'grafica':
        return `<div class="opt"><label>${tr('Qualità')}</label><div class="seg">${(['basso', 'medio', 'alto'] as const)
          .map((p) => `<button class="${s.graphics.preset === p ? 'on' : ''}" data-preset="${p}" aria-pressed="${s.graphics.preset === p}">${tr(p)}</button>`)
          .join('')}</div><output></output></div>
          <p class="note">${tr('Il livello medio bilancia dettaglio e fluidità. Se il gioco rallenta, scegli il livello basso.')}</p>
          ${this.toggle(tr('Mostra FPS'), s.graphics, 'showFps', 'graphics')}`;
      case 'comandi':
        return `<table class="keys-table">${CONTROLS.map(([k, d]) => `<tr><td><i class="kbd">${k}</i></td><td>${d}</td></tr>`).join('')}</table>`;
    }
  }

  // ------------------------------------------------------------------ eventi

  private bind(): void {
    const r = this.root;
    const fmtFor = (key: string, kind: string, v: number) =>
      key === 'aimAssist' ? (v === 0 ? tr('spenta') : `${Math.round(v * 100)}%`) : key === 'sensitivity' ? decimal((v * 1000).toFixed(1)) : key === 'fov' ? `${v}°` : key === 'cameraMotion' ? (v === 0 ? tr('spento') : `${Math.round(v * 100)}%`) : kind === 'audio' ? `${Math.round(v * 100)}%` : decimal(v.toFixed(2)) + '×';
    r.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => {
      b.onclick = () => {
        this.showMenu(b.dataset.tab as MenuTab);
        r.querySelector<HTMLButtonElement>('.tab.on')?.focus({ preventScroll: true });
      };
    });
    r.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => (b.onclick = () => setLang(b.dataset.lang as Lang)));
    r.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => (b.onclick = () => this.act.play((b.dataset.mode ?? 'poligono') as ModeTile['id'])));
    r.querySelectorAll<HTMLElement>('[data-diff]').forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        this.s.profile.difficulty = el.dataset.diff as Difficulty;
        this.act.changed('profile');
        r.querySelectorAll('[data-diff]').forEach(item => item.setAttribute('aria-pressed', String(el === item)));
      };
    });
    r.querySelectorAll<HTMLButtonElement>('[data-a]').forEach((b) => {
      b.onclick = () => {
        const a = b.dataset.a!;
        if (a === 'back') this.back();
        else if (a === 'resume') this.act.resume();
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
        r.querySelector<HTMLButtonElement>('[data-f][aria-pressed=true]')?.focus({ preventScroll: true });
      };
    });
    const name = r.querySelector<HTMLInputElement>('.m-name');
    if (name) {
      name.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') name.blur(); };
      name.onchange = () => {
        this.s.profile.name = name.value.trim().slice(0, 16) || tr('Soldato');
        name.value = this.s.profile.name;
        const caption = r.querySelector('.p-text b');
        if (caption) caption.textContent = name.value;
        this.act.changed('profile');
      };
    }
    r.querySelectorAll<HTMLButtonElement>('[data-st]').forEach((b) => {
      b.onclick = () => {
        this.settingsTab = b.dataset.st as SettingsTab;
        this.render();
        r.querySelector<HTMLButtonElement>(`[data-st="${b.dataset.st}"]`)?.focus({ preventScroll: true });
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
        r.querySelector<HTMLButtonElement>(`[data-tk="${b.dataset.tk}"]`)?.focus({ preventScroll: true });
      };
    });
    r.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) => {
      b.onclick = () => {
        this.s.graphics.preset = b.dataset.preset as Settings['graphics']['preset'];
        this.act.changed('graphics');
        this.render();
        r.querySelector<HTMLButtonElement>(`[data-preset="${b.dataset.preset}"]`)?.focus({ preventScroll: true });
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
