/**
 * Sala d'attesa del multiplayer in rete locale: indirizzo da condividere, giocatori collegati,
 * difficoltà dei bot (che ${tr('riempiono i posti liberi')} fino a 12), avvio della partita.
 */
import './theme.css';
import './lanLobby.css';
import type { Difficulty, LobbyPlayer, RoomState, TeamMode } from '@uf/shared';
import { tr } from '../i18n';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const FACTION: Record<string, string> = { us: tr('Stati Uniti'), de: tr('Germania'), ru: tr('Unione Sovietica') };
const DIFFS: [Difficulty, string][] = [['recluta', tr('Recluta')], ['veterano', tr('Veterano')], ['eroe', tr('Eroe')]];
const MODES: [TeamMode, string][] = [['solo', tr('Tutti contro tutti')], ['squad2', tr('Squadre da 2')], ['squad3', tr('Squadre da 3')], ['squad4', tr('Squadre da 4')]];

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
    this.frame(`<p class="lan-status">${tr('Collegamento al server…')}</p>`);
  }

  /** Nessun server: spiega come avviarlo. */
  offline(): void {
    this.frame(`
      <p class="lan-status bad">${tr('Nessun server trovato.')}</p>
      <ol class="lan-help">
        <li>${tr('Sul PC che ospita, apri il Terminale nella cartella del gioco e scrivi {comando}.', { comando: '<code>pnpm lan</code>' })}</li>
        <li>${tr('Compare un indirizzo come {indirizzo}: aprilo nel browser di ogni PC.', { indirizzo: '<code>http://192.168.1.55:8080</code>' })}</li>
        <li>${tr('Tutti devono essere sulla stessa rete (stesso Wi-Fi o cavo).')}</li>
      </ol>
      <div class="lan-actions"><button data-l="retry" class="primary">${tr('Riprova')}</button><button data-l="leave">${tr('Indietro')}</button></div>`);
  }

  update(state: RoomState, players: LobbyPlayer[], countdown: number, difficulty: Difficulty, mode: TeamMode, address: string): void {
    this.difficulty = difficulty;
    this.mode = mode;
    const status =
      state === 'countdown' ? tr('La partita inizia tra {n}…', { n: `<b>${countdown}</b>` })
      : state === 'playing' ? tr('La partita è iniziata. Entrerai nella prossima.')
      : state === 'results' ? tr('Partita conclusa. Rientro in sala tra poco.')
      : tr('Chiunque nella sala può avviare la partita.');
    const bots = Math.max(0, 12 - players.length);
    this.frame(`
      <div class="lan-share">
        <small>${tr('Invita chi è sulla stessa rete')}</small>
        <b>${esc(address || location.origin)}</b>
      </div>
      <p class="lan-status">${status}</p>
      <ul class="lan-players">
        ${players.map((p) => `<li class="${p.id === this.me ? 'me' : ''}"><i class="f-${esc(p.faction)}"></i><b>${esc(p.name)}</b><small>${FACTION[p.faction] ?? ''}${p.playing ? ` · ${tr('in partita')}` : ''}</small></li>`).join('')}
        ${bots ? `<li class="bots"><i></i><b>${tr('{n} bot', { n: bots })}</b><small>${tr('riempiono i posti liberi')}</small></li>` : ''}
      </ul>
      <div class="lan-diff lan-mode"><small>${tr('Modalità')}</small>${MODES.map(([m, n]) => `<button data-m="${m}" aria-pressed="${m === this.mode}" class="${m === this.mode ? 'on' : ''}" ${state !== 'lobby' ? 'disabled' : ''}>${n}</button>`).join('')}</div>
      <p class="lan-note">${this.mode === 'solo' ? tr('Ogni giocatore gareggia da solo.') : tr('Siete nella stessa squadra. Le altre sono formate da bot. Il fuoco amico è disattivato.')}</p>
      <div class="lan-diff"><small>${tr('Bot')}</small>${DIFFS.map(([d, n]) => `<button data-d="${d}" aria-pressed="${d === this.difficulty}" class="${d === this.difficulty ? 'on' : ''}" ${state !== 'lobby' ? 'disabled' : ''}>${n}</button>`).join('')}</div>
      <div class="lan-actions">
        <button data-l="start" class="primary" ${state !== 'lobby' ? 'disabled' : ''}>${tr('Avvia partita')}</button>
        <button data-l="arsenal">${tr('Armeria')}</button>
        <button data-l="leave">${tr('Esci')}</button>
      </div>
      <p class="lan-warn">${tr('La rete locale non è cifrata. Non usare password personali.')}</p>`);
  }

  private frame(body: string): void {
    this.el.innerHTML = `<div class="lan-box"><div class="lan-kicker">${tr('Multiplayer · rete locale')}</div><h1>${tr('Sala d’attesa')}</h1>${body}</div>`;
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
        if (note) note.textContent = this.mode === 'solo' ? tr('Ogni giocatore gareggia da solo.') : tr('Siete nella stessa squadra. Le altre sono formate da bot. Il fuoco amico è disattivato.');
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
