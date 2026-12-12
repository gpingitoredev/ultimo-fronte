/** Scelta della campagna: la missione 1 e la prova. Più avanti qui ci sarà il tavolo di guerra in 3D. */
import './game.css';
import type { Mission } from '@uf/shared';
import type { CampaignGame } from './game';
import { lang, tr } from '../i18n';

export interface PanelActions {
  play(m: Mission, resume: boolean): void;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export class CampaignPanel {
  private readonly el = document.createElement('div');

  constructor(parent: HTMLElement, private readonly game: CampaignGame, private readonly missions: { mission: Mission; trial: Mission }, private readonly act: PanelActions) {
    this.el.className = 'cp';
    this.el.hidden = true;
    parent.appendChild(this.el);
    window.addEventListener('keydown', (e) => {
      if (this.el.hidden) return;
      // il menu che sta sotto non deve ricevere i tasti
      e.stopImmediatePropagation();
      if (e.code === 'Escape') this.el.hidden = true;
    }, true);
  }

  private button(box: HTMLElement, label: string, note: string, plain: boolean, click: (b: HTMLButtonElement) => void): void {
    const b = document.createElement('button');
    b.classList.toggle('plain', plain);
    b.append(document.createElement('span'), document.createElement('small'));
    b.firstElementChild!.textContent = label;
    b.lastElementChild!.textContent = note;
    b.onclick = () => click(b);
    box.append(b);
  }

  show(): void {
    const { mission, trial } = this.missions;
    const saved = this.game.checkpointFor(mission), done = this.game.completed(mission);
    this.el.innerHTML = `<div class="cp-box"><h2>${tr(mission.title)}</h2>
      <p>${tr('Omaha Beach, 6 giugno 1944, ore 6:30. Avanza da un riparo all’altro e muoviti quando le mitragliatrici smettono di sparare.')}
      ${done ? tr('Completata in {tempo}.', { tempo: clock(done.time) }) : ''}${lang === 'en' ? ' Voices are in Italian, with English subtitles.' : ''}</p></div>`;
    const box = this.el.firstElementChild as HTMLElement;
    const go = (m: Mission, resume: boolean) => {
      this.el.hidden = true;
      this.act.play(m, resume);
    };
    if (saved) this.button(box, tr('Riprendi'), `${saved.name} · ${clock(saved.time)}`, false, () => go(mission, true));
    let sure = false;
    this.button(box, saved ? tr('Ricomincia') : tr('Comincia'), tr('con il prologo'), !!saved, (b) => {
      // ricominciare cancella il checkpoint: serve un secondo clic
      if (saved && !sure) {
        sure = true;
        b.lastElementChild!.textContent = tr('Perdi il checkpoint: clicca ancora');
        return;
      }
      go(mission, false);
    });
    this.button(box, tr(trial.title), tr('azione breve sull’altra mappa'), true, () => go(trial, false));
    this.button(box, tr('Indietro'), 'Esc', true, () => (this.el.hidden = true));
    this.el.hidden = false;
    this.el.querySelector('button')!.focus();
  }
}
