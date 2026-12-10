/**
 * Schermata di fine partita del battle royale: vittoria o eliminazione, posizione,
 * uccisioni, tempo; pulsanti per una nuova partita o per tornare al menu.
 */
import './theme.css';
import './results.css';

export interface ResultData {
  place: number;
  total: number;
  kills: number;
  killer: string | null;
  weapon: string;
  won: boolean;
  time: number;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class Results {
  private readonly el: HTMLDivElement;

  constructor(
    parent: HTMLElement,
    private readonly act: { again(): void; menu(): void },
  ) {
    this.el = document.createElement('div');
    this.el.className = 'results';
    this.el.style.display = 'none';
    parent.appendChild(this.el);
  }

  get visible(): boolean {
    return this.el.style.display !== 'none';
  }

  show(r: ResultData): void {
    const m = Math.floor(r.time / 60);
    const time = `${m}:${String(Math.floor(r.time % 60)).padStart(2, '0')}`;
    const points = r.kills * 100 + Math.max(0, r.total - r.place) * 25 + (r.won ? 500 : 0);
    const cause = r.won
      ? 'Ultimo in piedi sulla spiaggia di Normandia.'
      : r.killer
        ? `Eliminato da <b>${esc(r.killer)}</b>${r.weapon && r.weapon !== 'zona' ? ` · ${esc(r.weapon)}` : ''}`
        : r.weapon === 'zona'
          ? 'Sei rimasto fuori dalla zona.'
          : 'Sei caduto.';
    this.el.innerHTML = `
      <div class="r-box ${r.won ? 'won' : ''}">
        <div class="r-kicker">${r.won ? 'Battle royale · vittoria' : 'Battle royale · fine partita'}</div>
        <h1>${r.won ? 'Vittoria' : `#${r.place}`}<small>${r.won ? '' : ` su ${r.total}`}</small></h1>
        <p class="r-cause">${cause}</p>
        <div class="r-stats">
          <span><b>${r.place}°</b><em>posizione</em></span>
          <span><b>${r.kills}</b><em>uccisioni</em></span>
          <span><b>${time}</b><em>sopravvissuto</em></span>
          <span><b>${points}</b><em>punti</em></span>
        </div>
        <div class="r-actions">
          <button data-r="again" class="primary">Nuova partita</button>
          <button data-r="menu">Torna al menu</button>
        </div>
      </div>`;
    this.el.querySelector<HTMLButtonElement>('[data-r="again"]')!.onclick = () => this.act.again();
    this.el.querySelector<HTMLButtonElement>('[data-r="menu"]')!.onclick = () => this.act.menu();
    this.el.style.display = '';
  }

  hide(): void {
    this.el.style.display = 'none';
  }
}
