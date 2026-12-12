/** Scelta della campagna: prologo, inizio, ripresa. Più avanti qui ci sarà il tavolo di guerra in 3D. */
import './game.css';
import type { Mission } from '@uf/shared';
import type { CampaignGame } from './game';

export interface PanelActions {
  prologue(): void;
  play(m: Mission, resume: boolean): void;
  back(): void;
}

export class CampaignPanel {
  private readonly el = document.createElement('div');

  constructor(parent: HTMLElement, private readonly game: CampaignGame, private readonly mission: Mission, private readonly act: PanelActions) {
    this.el.className = 'cp';
    this.el.hidden = true;
    parent.appendChild(this.el);
    window.addEventListener('keydown', (e) => {
      if (this.el.hidden) return;
      // il menu che sta sotto non deve ricevere i tasti
      e.stopImmediatePropagation();
      if (e.code === 'Escape') this.hide(() => this.act.back());
    }, true);
  }

  private hide(then: () => void): void {
    this.el.hidden = true;
    then();
  }

  show(): void {
    const c = this.game.checkpointFor(this.mission), done = this.game.completed(this.mission);
    const time = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    let sure = false;
    this.el.innerHTML = `<div class="cp-box">
      <h2>Campagna</h2>
      <p>Il prologo della missione 1 è pronto. La missione vera è in costruzione: intanto puoi provare obiettivi,
        checkpoint e salvataggio con un’azione breve sulla spiaggia.${done ? ` Già completata in ${time(done.time)}.` : ''}</p>
      ${c ? `<button data-a="resume"><span>Riprendi</span><small></small></button>` : ''}
      <button data-a="new" class="${c ? 'plain' : ''}"><span>${c ? 'Ricomincia la prova' : 'Comincia la prova'}</span><small></small></button>
      <button data-a="prologue" class="plain"><span>Guarda il prologo</span><small>Dog Green · 1:40</small></button>
      <button data-a="back" class="plain"><span>Indietro</span><small>Esc</small></button></div>`;
    const b = (a: string) => this.el.querySelector<HTMLButtonElement>(`[data-a="${a}"]`);
    if (c) b('resume')!.lastElementChild!.textContent = `${c.name} · ${time(c.time)}`;
    if (c) b('resume')!.onclick = () => this.hide(() => this.act.play(this.mission, true));
    b('new')!.onclick = () => {
      // ricominciare cancella il checkpoint: serve un secondo clic
      if (c && !sure) {
        sure = true;
        b('new')!.lastElementChild!.textContent = 'Perdi il checkpoint: clicca ancora';
        return;
      }
      this.hide(() => this.act.play(this.mission, false));
    };
    b('prologue')!.onclick = () => this.hide(() => this.act.prologue());
    b('back')!.onclick = () => this.hide(() => this.act.back());
    this.el.hidden = false;
    this.el.querySelector('button')!.focus();
  }
}
