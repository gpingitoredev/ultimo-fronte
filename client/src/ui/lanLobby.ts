/**
 * Sala d'attesa del multiplayer in rete locale: indirizzo da condividere, giocatori collegati,
 * difficoltà dei bot (che riempiono i posti liberi fino a 12), avvio della partita.
 */
import './theme.css';
import './lanLobby.css';
import type { Difficulty, LobbyPlayer, RoomState, TeamMode } from '@uf/shared';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const FACTION: Record<string, string> = { us: 'Stati Uniti', de: 'Germania', ru: 'Unione Sovietica' };
const DIFFS: [Difficulty, string][] = [['recluta', 'Recluta'], ['veterano', 'Veterano'], ['eroe', 'Eroe']];
const MODES: [TeamMode, string][] = [['solo', 'Tutti contro tutti'], ['squad2', 'Squadre da 2'], ['squad3', 'Squadre da 3'], ['squad4', 'Squadre da 4']];

export interface LanLobbyActions {
  start(difficulty: Difficulty, mode: TeamMode): void;
  arsenal(): void;
  leave(): void;
  retry(): void;
}

export class LanLobby {
  private readonly el: HTMLDivElement;
  private difficulty: Difficulty = 'veterano';
  private mode: TeamMode = 'solo';
  me = 0;

  constructor(
    parent: HTMLElement,
    private readonly act: LanLobbyActions,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'lan';
    this.el.style.display = 'none';
    parent.appendChild(this.el);
  }

  get visible(): boolean {
    return this.el.style.display !== 'none';
  }

  hide(): void {
    this.el.style.display = 'none';
  }

  /** In collegamento. */
  connecting(): void {
    this.frame(`<p class="lan-status">Collegamento al server…</p>`);
  }

  /** Nessun server: spiega come avviarlo. */
  offline(): void {
    this.frame(`
      <p class="lan-status bad">Nessun server trovato.</p>
      <ol class="lan-help">
        <li>Sul PC che ospita, apri il Terminale nella cartella del gioco e scrivi <code>pnpm lan</code>.</li>
        <li>Compare un indirizzo come <code>http://192.168.1.55:8080</code>: aprilo nel browser di ogni PC.</li>
        <li>Tutti devono essere sulla stessa rete (stesso Wi-Fi o cavo).</li>
      </ol>
      <div class="lan-actions"><button data-l="retry" class="primary">Riprova</button><button data-l="leave">Indietro</button></div>`);
  }

  update(state: RoomState, players: LobbyPlayer[], countdown: number, difficulty: Difficulty, mode: TeamMode, address: string): void {
    this.difficulty = difficulty;
    this.mode = mode;
    const status =
      state === 'countdown' ? `La partita inizia tra <b>${countdown}</b>…`
      : state === 'playing' ? 'La partita è iniziata. Entrerai nella prossima.'
      : state === 'results' ? 'Partita conclusa. Rientro in sala tra poco.'
      : 'Chiunque nella sala può avviare la partita.';
    const bots = Math.max(0, 12 - players.length);
    this.frame(`
      <div class="lan-share">
        <small>Invita chi è sulla stessa rete</small>
        <b>${esc(address || location.origin)}</b>
      </div>
      <p class="lan-status">${status}</p>
      <ul class="lan-players">
        ${players.map((p) => `<li class="${p.id === this.me ? 'me' : ''}"><i class="f-${esc(p.faction)}"></i><b>${esc(p.name)}</b><small>${FACTION[p.faction] ?? ''}${p.playing ? ' · in partita' : ''}</small></li>`).join('')}
        ${bots ? `<li class="bots"><i></i><b>${bots} bot</b><small>riempiono i posti liberi</small></li>` : ''}
      </ul>
      <div class="lan-diff lan-mode"><small>Modalità</small>${MODES.map(([m, n]) => `<button data-m="${m}" aria-pressed="${m === this.mode}" class="${m === this.mode ? 'on' : ''}" ${state !== 'lobby' ? 'disabled' : ''}>${n}</button>`).join('')}</div>
      <p class="lan-note">${this.mode === 'solo' ? 'Ogni giocatore gareggia da solo.' : 'Siete nella stessa squadra. Le altre sono formate da bot. Il fuoco amico è disattivato.'}</p>
      <div class="lan-diff"><small>Bot</small>${DIFFS.map(([d, n]) => `<button data-d="${d}" aria-pressed="${d === this.difficulty}" class="${d === this.difficulty ? 'on' : ''}" ${state !== 'lobby' ? 'disabled' : ''}>${n}</button>`).join('')}</div>
      <div class="lan-actions">
        <button data-l="start" class="primary" ${state !== 'lobby' ? 'disabled' : ''}>Avvia partita</button>
        <button data-l="arsenal">Armeria</button>
        <button data-l="leave">Esci</button>
      </div>
      <p class="lan-warn">La rete locale non è cifrata. Non usare password personali.</p>`);
  }

  private frame(body: string): void {
    this.el.innerHTML = `<div class="lan-box"><div class="lan-kicker">Multiplayer · rete locale</div><h1>Sala d’attesa</h1>${body}</div>`;
    this.el.style.display = '';
    this.el.querySelectorAll<HTMLButtonElement>('[data-d]').forEach((b) => {
      b.onclick = () => {
        this.difficulty = b.dataset.d as Difficulty;
        this.el.querySelectorAll('[data-d]').forEach((x) => {
          x.classList.toggle('on', x === b);
          x.setAttribute('aria-pressed', String(x === b));
        });
      };
    });
    this.el.querySelectorAll<HTMLButtonElement>('[data-m]').forEach((b) => {
      b.onclick = () => {
        this.mode = b.dataset.m as TeamMode;
        this.el.querySelectorAll('[data-m]').forEach((x) => {
          x.classList.toggle('on', x === b);
          x.setAttribute('aria-pressed', String(x === b));
        });
        const note = this.el.querySelector('.lan-note');
        if (note) note.textContent = this.mode === 'solo' ? 'Ogni giocatore gareggia da solo.' : 'Siete nella stessa squadra. Le altre sono formate da bot. Il fuoco amico è disattivato.';
      };
    });
    this.el.querySelectorAll<HTMLButtonElement>('[data-l]').forEach((b) => {
      b.onclick = () => {
        const a = b.dataset.l;
        if (a === 'start') this.act.start(this.difficulty, this.mode);
        else if (a === 'arsenal') this.act.arsenal();
        else if (a === 'leave') this.act.leave();
        else if (a === 'retry') this.act.retry();
      };
    });
  }
}
