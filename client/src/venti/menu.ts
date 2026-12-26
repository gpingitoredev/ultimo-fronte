/** Menu di Quattroventi: scelta del corridore, impostazioni, pausa e risultati. */
import { RUNNERS, getRunner, getWeapon, type Arena, type Match } from '@uf/shared';
import { lang, setLang, tr, type Lang } from '../i18n';
import type { loadSettings } from '../ui/tuning';
import { esc, tableHtml } from './hud';
import { WIND_COLOR, WIND_NAME, css } from './palette';

type Settings = ReturnType<typeof loadSettings>;
export interface VentiPrefs { runner: string }

const BIO: Record<string, [string, number, number, number]> = {
  // testo, velocità, resistenza, distanza a cui rende (0..100)
  brina: [tr('Viene dal ghiacciaio e ha pazienza. Un colpo alla testa da lontano e il duello è finito.'), 62, 60, 100],
  duna: [tr('La più svelta dell’isola. Entra scivolando, svuota il caricatore ed è già altrove.'), 92, 42, 38],
  fronda: [tr('Spirito della giungla, a suo agio ovunque. La carabina va bene a ogni distanza.'), 70, 60, 68],
  brace: [tr('Fabbro del vulcano, con la corazza addosso. Da vicino nessuno resta in piedi.'), 46, 92, 18],
};

export class VentiMenu {
  private readonly el = document.createElement('div');
  private stage: 'menu' | 'pausa' | 'fine' | null = null;

  constructor(private readonly s: Settings, private readonly prefs: VentiPrefs, private readonly cb: {
    play(): void; resume(): void; quit(): void; runner(id: string): void; changed(graphics: boolean): void;
  }) {
    document.body.append(this.el);
  }

  get open(): boolean { return this.stage !== null; }
  hide(): void { this.stage = null; this.el.className = ''; this.el.replaceChildren(); }
  private draw(cls: string, html: string): void { this.el.className = `vm ${cls}`; this.el.innerHTML = html; this.el.scrollTop = 0; }
  private on(sel: string, fn: (e: HTMLElement) => void): void { this.el.querySelectorAll<HTMLElement>(sel).forEach((e) => e.addEventListener('click', () => fn(e))); }

  menu(): void {
    this.stage = 'menu';
    const r = getRunner(this.prefs.runner), [bio, sp, ar, di] = BIO[r.id]!;
    const c = (id: string) => css(WIND_COLOR[getRunner(id).wind]);
    this.draw('', `
      <header><h1>Quattroventi</h1><p>${tr('Un’isola sospesa dove si incontrano ghiaccio, deserto, giungla e lava. Quattro minuti, dodici corridori, e il vento che ti porta dove vuoi.')}</p></header>
      <section class="who"><div class="cards" role="group" aria-label="${tr('Scegli il corridore')}">${RUNNERS.map((x) => `<button data-r="${x.id}" aria-pressed="${x.id === r.id}" style="--c:${c(x.id)}"><b>${x.name}</b><small>${WIND_NAME[x.wind]}</small></button>`).join('')}</div>
        <div class="bio" style="--c:${c(r.id)}"><p>${bio}</p><div class="stat">
          <span>${tr('Velocità')}</span><u style="--v:${sp}%"></u><span>${tr('Resistenza')}</span><u style="--v:${ar}%"></u><span>${tr('Distanza')}</span><u style="--v:${di}%"></u>
          <span>${tr('Armi')}</span><span>${r.loadout.map((w) => tr(getWeapon(w).name)).join(', ')}</span></div></div></section>
      <footer class="go"><button class="btn play">${tr('Gioca')}</button><button class="btn set-b">${tr('Impostazioni')}</button><a class="btn" href="${import.meta.env.BASE_URL}">Ultimo Fronte</a></footer>`);
    this.on('[data-r]', (e) => {
      this.prefs.runner = e.dataset.r!;
      this.cb.runner(this.prefs.runner);
      this.menu();
      (this.el.querySelector(`[data-r=${this.prefs.runner}]`) as HTMLElement).focus();
    });
    this.on('.play', () => this.cb.play());
    this.on('.set-b', () => this.settings(() => this.menu()));
  }

  pause(): void {
    this.stage = 'pausa';
    this.draw('mid', `<div class="box"><h2>${tr('Bonaccia')}</h2><p>${tr('La partita è ferma. Il vento ti aspetta.')}</p>
      <div class="go"><button class="btn play">${tr('Riprendi')}</button><button class="btn set-b">${tr('Impostazioni')}</button><button class="btn quit">${tr('Esci al menu')}</button></div>${this.keys()}</div>`);
    this.on('.play', () => this.cb.resume());
    this.on('.set-b', () => this.settings(() => this.pause()));
    this.on('.quit', () => this.cb.quit());
  }

  results(match: Match, arena: Arena, me: number): void {
    this.stage = 'fine';
    const place = arena.table.findIndex((t) => t.id === me) + 1, first = match.get(arena.table[0]!.id)!;
    this.draw('mid', `<div class="box"><h2>${place === 1 ? tr('Hai domato i venti') : tr('{n}º posto', { n: place })}</h2><p>${place === 1 ? tr('Nessuno sull’isola ha fatto più punti di te.') : tr('Vince {nome} con {p} punti.', { nome: esc(first.name), p: arena.table[0]!.score })}</p>
      ${tableHtml(match, arena, me)}<div class="go"><button class="btn play">${tr('Rivincita')}</button><button class="btn quit">${tr('Cambia corridore')}</button></div></div>`);
    this.on('.play', () => this.cb.play());
    this.on('.quit', () => this.cb.quit());
  }

  private keys(): string {
    return `<div class="keys">${[['WASD', tr('muoviti')], [tr('Spazio'), tr('salta')], ['Shift', tr('accovacciati, in corsa scivoli')], ['R', tr('ricarica')], ['G', tr('granata')], ['1 2', tr('armi')], ['Tab', tr('classifica')]].map(([k, t]) => `<span><kbd>${k}</kbd> ${t}</span>`).join('')}</div>`;
  }

  private settings(back: () => void): void {
    const s = this.s;
    const range = (id: string, label: string, v: number, min: number, max: number, step: number) => `<label for="q-${id}">${label}</label><input type="range" id="q-${id}" min="${min}" max="${max}" step="${step}" value="${v}"><output>${v}</output>`;
    const pick = (id: string, label: string, v: string, list: [string, string][]) => `<label for="q-${id}">${label}</label><select id="q-${id}">${list.map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    this.draw('mid', `<div class="box"><h2>${tr('Impostazioni')}</h2><p>${tr('Valgono anche per Ultimo Fronte.')}</p><div class="set">
      <label for="q-name">${tr('Nome')}</label><input type="text" id="q-name" maxlength="16" value="${esc(s.profile.name)}">
      ${pick('diff', tr('Avversari'), s.profile.difficulty, [['recluta', tr('Brezza')], ['veterano', tr('Vento forte')], ['eroe', tr('Uragano')]])}
      ${range('sens', tr('Sensibilità del mouse'), Math.round(s.input.sensitivity * 10000), 2, 60, 1)}
      ${range('assist', tr('Mira assistita'), Math.round(s.input.aimAssist * 100), 0, 100, 5)}
      ${range('fov', tr('Campo visivo'), s.view.fov, 60, 110, 1)}
      ${range('vol', tr('Volume'), Math.round(s.audio.sfxVolume * 100), 0, 100, 5)}
      ${pick('gfx', tr('Grafica'), s.graphics.preset, [['basso', tr('basso')], ['medio', tr('medio')], ['alto', tr('alto')]])}
      ${pick('lang', tr('Lingua'), lang, [['it', 'Italiano'], ['en', 'English']])}
      </div><div class="go"><button class="btn play">${tr('Fatto')}</button></div>${this.keys()}</div>`);
    const f = (id: string, set: (v: string) => void, gfx = false) => {
      const e = this.el.querySelector(`#q-${id}`) as HTMLInputElement;
      e.addEventListener('input', () => {
        set(e.value);
        if (e.type === 'range') (e.nextElementSibling as HTMLOutputElement).value = e.value;
        this.cb.changed(gfx);
      });
    };
    f('name', (v) => (s.profile.name = v.trim() || tr('Soldato')));
    f('diff', (v) => (s.profile.difficulty = v as Settings['profile']['difficulty']));
    f('sens', (v) => (s.input.sensitivity = Number(v) / 10000));
    f('assist', (v) => (s.input.aimAssist = Number(v) / 100));
    f('fov', (v) => (s.view.fov = Number(v)));
    f('vol', (v) => (s.audio.sfxVolume = Number(v) / 100));
    f('gfx', (v) => (s.graphics.preset = v as Settings['graphics']['preset']), true);
    f('lang', (v) => setLang(v as Lang));
    this.on('.play', back);
  }
}
