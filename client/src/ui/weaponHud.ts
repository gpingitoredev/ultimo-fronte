/**
 * Interfaccia delle armi: munizioni (in basso a destra), mirino dinamico,
 * segnale di colpo a segno, numeri del danno, cannocchiale.
 */
import * as THREE from 'three';
import type { WeaponDef } from '@uf/shared';

import { skull, slotIcon } from './fieldIcons';
import { Reticle } from './reticle';
import { tr } from '../i18n';

const MODE_LABEL: Record<string, string> = { auto: 'AUTO', semi: 'SEMI', bolt: tr('OTTURATORE'), pump: tr('POMPA'), break: tr('DOPPIA') };

export class WeaponHud {
  private readonly el: HTMLDivElement;
  private readonly mag: HTMLSpanElement;
  private readonly reserve: HTMLSpanElement;
  private readonly mode: HTMLDivElement;
  private readonly bar: HTMLDivElement;
  private readonly slots: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly reticle: Reticle;
  private readonly hitmark: HTMLDivElement;
  private readonly scope: HTMLDivElement;
  private readonly numbers: HTMLDivElement;
  private readonly pips: HTMLDivElement;
  private readonly blink: HTMLDivElement;
  private readonly medals: HTMLDivElement;
  private rounds: HTMLElement[] = [];
  private previous = -1;
  private previousReserve = -1;
  private hitTime = 0;
  private readonly floating: { el: HTMLDivElement; pos: THREE.Vector3; life: number }[] = [];

  constructor(root: HTMLElement) {
    root.insertAdjacentHTML(
      'beforeend',
      `<div class="whud" role="group" aria-label="${tr('Equipaggiamento')}">
         <div class="whud-slots" role="list" aria-label="${tr('Slot armi')}"></div>
         <div class="whud-panel">
           <div class="whud-ammo">
             <span class="whud-mag" aria-label="${tr('Colpi disponibili')}">0</span>
             <span class="whud-sep" aria-hidden="true"></span>
             <div><small>${tr('Riserva')}</small><span class="whud-res">0</span></div>
           </div>
           <div class="whud-status">
             <div class="whud-mode"></div>
             <div class="whud-pips" aria-hidden="true"></div>
           </div>
           <div class="whud-bar"><div></div></div>
         </div>
       </div>
       <div class="medals" role="status"></div>
       <div class="whud-hint"></div>
       <div class="hitmark"><i></i><i></i><i></i><i></i></div>
       <div class="scope"><div class="scope-reticle"></div></div>
       <div class="scope-blink"></div>
       <div class="dmg-numbers"></div>`,
    );
    const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
    this.el = q('.whud');
    this.mag = q('.whud-mag');
    this.reserve = q('.whud-res');
    this.mode = q('.whud-mode');
    this.bar = q('.whud-bar > div');
    this.slots = q('.whud-slots');
    this.hint = q('.whud-hint');
    this.hitmark = q('.hitmark');
    this.scope = q('.scope');
    this.numbers = q('.dmg-numbers');
    this.pips = q('.whud-pips');
    this.blink = q('.scope-blink');
    this.medals = q('.medals');
    // sopra il cannocchiale (il puntino si vede anche lì), sotto il buio di passaggio
    this.reticle = new Reticle(this.blink);
    // il vecchio mirino fisso non serve più
    root.querySelector('.crosshair')?.remove();
  }

  setWeapon(def: WeaponDef, slotIndex: number, defs: readonly WeaponDef[]): void {
    this.mode.textContent = MODE_LABEL[def.mode];
    this.reticle.setWeapon(def);
    this.slots.replaceChildren(...defs.map((item, i) => {
      const row = document.createElement('div');
      row.className = 'whud-slot';
      row.setAttribute('role', 'listitem');
      row.setAttribute('aria-current', String(i === slotIndex));
      row.setAttribute('aria-label', `Slot ${i+1}, ${tr(item.name)}${i === slotIndex ? `, ${tr('in uso')}` : ''}`);
      row.innerHTML = `<kbd>${i + 1}</kbd>${slotIcon(item)}<span></span>`;
      row.lastElementChild!.textContent = tr(item.name);
      if (tr(item.name).length > 21) row.classList.add('long');
      return row;
    }));
    this.pips.dataset.shape = def.slot === 'secondaria' ? 'short'
      : def.mode === 'pump' || def.mode === 'break' ? 'wide' : 'regular';
  }

  /** Una sagoma per colpo. Riusa i nodi durante la partita, anche con una raffica. */
  private ammo(count: number, reserve: number, capacity: number): void {
    if (this.rounds.length !== capacity) {
      this.previous = -1;
      this.rounds = Array.from({ length: capacity }, () => document.createElement('i'));
      this.pips.replaceChildren(...this.rounds);
      const cols = Math.ceil(capacity / Math.ceil(capacity / 20));
      this.pips.style.setProperty('--cols', String(cols));
      this.pips.classList.toggle('double', capacity > 20);
    }
    if (count !== this.previous) {
      this.mag.textContent = String(count);
      this.el.classList.toggle('low', count <= Math.ceil(capacity * 0.25));
      this.rounds.forEach((round, i) => {
        if (this.previous < 0 || (i < count) !== (i < this.previous)) round.classList.toggle('out', i >= count);
      });
      this.previous = count;
    }
    if (reserve !== this.previousReserve) {
      this.reserve.textContent = String(reserve);
      this.previousReserve = reserve;
    }
  }

  /**
   * @param spreadPx raggio della dispersione in pixel
   * @param reload avanzamento della ricarica (null se non ricarica)
   */
  update(dt: number, s: { ammo: number; reserve: number; magazine: number; spreadPx: number; ads: number; scope: number; reload: number | null; visible: boolean }): void {
    this.el.style.display = s.visible ? '' : 'none';
    this.ammo(s.ammo, s.reserve, s.magazine);
    this.el.classList.toggle('loading', s.reload !== null);
    this.medals.hidden = !s.visible;
    this.bar.style.width = s.reload !== null ? `${Math.round(s.reload * 100)}%` : '0%';
    this.bar.parentElement!.style.opacity = s.reload !== null ? '1' : '0';
    let hint = '';
    if (s.reload !== null) hint = tr('RICARICA');
    else if (s.ammo === 0 && s.reserve === 0) hint = tr('SENZA MUNIZIONI');
    else if (s.reserve > 0 && s.ammo <= Math.ceil(s.magazine * 0.25)) hint = tr('R per ricaricare');
    if (this.hint.textContent !== hint) this.hint.textContent = hint;
    this.hint.style.opacity = s.visible && hint ? '1' : '0';

    this.reticle.update(s);
    // entrando nel cannocchiale: un attimo di buio (l'occhio va alla lente), poi il reticolo
    this.scope.style.opacity = s.scope > 0.5 ? String((s.scope - 0.5) * 2) : '0';
    this.blink.style.opacity = String(Math.sin(Math.PI * s.scope) * 0.95);

    this.hitTime -= dt;
    this.hitmark.style.opacity = this.hitTime > 0 ? String(Math.min(1, this.hitTime / 0.12)) : '0';
  }

  /** Un solo avviso per evento, con l'eventuale bonus incorporato. */
  elimination(head: boolean): void {
    const row = document.createElement('div');
    row.className = 'medal kill';
    row.innerHTML = `${skull}<div>${tr('Eliminazione')}${head ? `<small>${tr('Colpo alla testa')}</small>` : ''}</div><b>+${head ? 150 : 100}</b>`;
    this.medals.prepend(row);
    while (this.medals.childElementCount > 2) this.medals.lastElementChild?.remove();
    setTimeout(() => row.remove(), 2050);
  }

  hit(kind: 'body' | 'head' | 'kill'): void {
    this.hitTime = kind === 'kill' ? 0.45 : 0.25;
    this.hitmark.className = `hitmark ${kind}`;
  }

  damageNumber(pos: THREE.Vector3, amount: number, head: boolean): void {
    const el = document.createElement('div');
    el.className = `dmg${head ? ' head' : ''}`;
    el.textContent = String(Math.round(amount));
    this.numbers.appendChild(el);
    this.floating.push({ el, pos: pos.clone(), life: 0.9 });
  }

  /** Aggiorna i numeri del danno (proiettati sullo schermo). */
  updateNumbers(dt: number, camera: THREE.Camera, w: number, h: number): void {
    for (let i = this.floating.length - 1; i >= 0; i--) {
      const f = this.floating[i]!;
      f.life -= dt;
      f.pos.y += dt * 0.8;
      if (f.life <= 0) {
        f.el.remove();
        this.floating.splice(i, 1);
        continue;
      }
      const p = f.pos.clone().project(camera);
      if (p.z > 1) {
        f.el.style.opacity = '0';
        continue;
      }
      f.el.style.transform = `translate(${((p.x + 1) / 2) * w}px, ${((1 - p.y) / 2) * h}px) translate(-50%, -50%)`;
      f.el.style.opacity = String(Math.min(1, f.life * 2.5));
    }
  }
}
