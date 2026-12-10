/**
 * Interfaccia delle armi: munizioni (in basso a destra), mirino dinamico,
 * segnale di colpo a segno, numeri del danno, cannocchiale.
 */
import * as THREE from 'three';
import type { WeaponDef } from '@uf/shared';

const FAMILY_LABEL: Record<string, string> = {
  pistola: 'Pistola', revolver: 'Revolver', mitra: 'Mitra', fucile_assalto: 'Fucile d’assalto', carabina: 'Carabina',
  bullpup: 'Bullpup', semiautomatico: 'Semiautomatico', fucile_pompa: 'Fucile a pompa', doppietta: 'Doppietta', precisione: 'Precisione',
};
const MODE_LABEL: Record<string, string> = { auto: 'AUTO', semi: 'SEMI', bolt: 'OTTURATORE', pump: 'POMPA', break: 'DOPPIA' };

export class WeaponHud {
  private readonly el: HTMLDivElement;
  private readonly name: HTMLDivElement;
  private readonly mag: HTMLSpanElement;
  private readonly reserve: HTMLSpanElement;
  private readonly mode: HTMLDivElement;
  private readonly bar: HTMLDivElement;
  private readonly slots: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly cross: HTMLDivElement;
  private readonly hitmark: HTMLDivElement;
  private readonly scope: HTMLDivElement;
  private readonly numbers: HTMLDivElement;
  private readonly pips: HTMLDivElement;
  private readonly blink: HTMLDivElement;
  private readonly medals: HTMLDivElement;
  private pipsKey = '';
  private hitTime = 0;
  private readonly floating: { el: HTMLDivElement; pos: THREE.Vector3; life: number }[] = [];

  constructor(root: HTMLElement) {
    root.insertAdjacentHTML(
      'beforeend',
      `<div class="whud">
         <div class="whud-slots"></div>
         <div class="whud-name"></div>
         <div class="whud-ammo"><span class="whud-mag">0</span><span class="whud-sep">/</span><span class="whud-res">0</span></div>
         <div class="whud-pips"></div>
         <div class="whud-mode"></div>
         <div class="whud-bar"><div></div></div>
       </div>
       <div class="medals"></div>
       <div class="whud-hint"></div>
       <div class="xhair"><i></i><i></i><i></i><i></i><b></b></div>
       <div class="hitmark"><i></i><i></i><i></i><i></i></div>
       <div class="scope"><div class="scope-reticle"></div></div>
       <div class="scope-blink"></div>
       <div class="dmg-numbers"></div>`,
    );
    const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
    this.el = q('.whud');
    this.name = q('.whud-name');
    this.mag = q('.whud-mag');
    this.reserve = q('.whud-res');
    this.mode = q('.whud-mode');
    this.bar = q('.whud-bar > div');
    this.slots = q('.whud-slots');
    this.hint = q('.whud-hint');
    this.cross = q('.xhair');
    this.hitmark = q('.hitmark');
    this.scope = q('.scope');
    this.numbers = q('.dmg-numbers');
    this.pips = q('.whud-pips');
    this.blink = q('.scope-blink');
    this.medals = q('.medals');
    // il vecchio mirino fisso non serve più
    root.querySelector('.crosshair')?.remove();
  }

  setWeapon(def: WeaponDef, slotIndex: number, slotNames: string[]): void {
    this.name.textContent = `${def.name}`;
    this.mode.textContent = `${FAMILY_LABEL[def.family] ?? ''} · ${MODE_LABEL[def.mode]}`;
    this.slots.innerHTML = slotNames.map((n, i) => `<span class="${i === slotIndex ? 'on' : ''}">${i + 1}<em>${n}</em></span>`).join('');
  }

  /**
   * @param spreadPx raggio della dispersione in pixel
   * @param reload avanzamento della ricarica (null se non ricarica)
   */
  update(dt: number, s: { ammo: number; reserve: number; magazine: number; spreadPx: number; ads: number; scope: number; reload: number | null; visible: boolean }): void {
    this.el.style.display = s.visible ? '' : 'none';
    this.mag.textContent = String(s.ammo);
    this.reserve.textContent = String(s.reserve);
    this.mag.classList.toggle('low', s.ammo <= Math.ceil(s.magazine * 0.25));
    // i colpi nel caricatore, uno per uno (fino a 40)
    const key = `${s.ammo}/${s.magazine}`;
    if (key !== this.pipsKey) {
      this.pipsKey = key;
      const n = Math.min(40, s.magazine);
      const full = Math.round((s.ammo / s.magazine) * n);
      this.pips.innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < n - full ? 'out' : ''}"></i>`).join('');
    }
    this.bar.style.width = s.reload !== null ? `${Math.round(s.reload * 100)}%` : '0%';
    this.bar.parentElement!.style.opacity = s.reload !== null ? '1' : '0';
    let hint = '';
    if (s.reload !== null) hint = 'RICARICA';
    else if (s.ammo === 0 && s.reserve === 0) hint = 'SENZA MUNIZIONI';
    else if (s.ammo <= Math.ceil(s.magazine * 0.25)) hint = 'R per ricaricare';
    this.hint.textContent = hint;
    this.hint.style.opacity = s.visible && hint ? '1' : '0';

    // mirino: sparisce mirando (si usano i mirini dell'arma)
    const gap = Math.max(3, Math.min(90, s.spreadPx));
    this.cross.style.setProperty('--gap', `${gap}px`);
    this.cross.style.opacity = String(s.visible ? Math.max(0, 1 - s.ads * 3) : 0);
    // entrando nel cannocchiale: un attimo di buio (l'occhio va alla lente), poi il reticolo
    this.scope.style.opacity = s.scope > 0.5 ? String((s.scope - 0.5) * 2) : '0';
    this.blink.style.opacity = String(Math.sin(Math.PI * s.scope) * 0.95);

    this.hitTime -= dt;
    this.hitmark.style.opacity = this.hitTime > 0 ? String(Math.min(1, this.hitTime / 0.12)) : '0';
  }

  /** Medaglia al centro dello schermo (es. "Colpo alla testa +50"). */
  medal(text: string, points: number, kill = false): void {
    const d = document.createElement('div');
    d.className = `medal${kill ? ' kill' : ''}`;
    d.innerHTML = `${text} <b>+${points}</b>`;
    this.medals.appendChild(d);
    setTimeout(() => d.remove(), 1700);
    while (this.medals.children.length > 3) this.medals.firstElementChild?.remove();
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
