/**
 * Il mirino al centro dello schermo.
 *
 * - il puntino c'è sempre, anche mirando e dentro il cannocchiale: segna dove va il colpo;
 * - le linee si allargano con la dispersione vera dell'arma e si stringono mirando;
 * - forma e misura cambiano con l'arma: più l'arma arriva lontano, più le linee sono lunghe
 *   e sottili; nei fucili a pallini un cerchio mostra dove finisce la rosata.
 */
import type { WeaponDef, WeaponFamily } from '@uf/shared';
import './reticle.css';

/** croce: 4 linee · tre: senza quella in alto · rosata: cerchio · canne: due archi ai lati */
type Shape = 'croce' | 'tre' | 'rosata' | 'canne';

const SHAPE: Record<WeaponFamily, Shape> = {
  pistola: 'tre', revolver: 'tre', mitra: 'croce', fucile_assalto: 'croce', carabina: 'croce', bullpup: 'croce',
  semiautomatico: 'croce', precisione: 'tre', fucile_pompa: 'rosata', doppietta: 'canne',
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export class Reticle {
  private readonly el: HTMLDivElement;
  private readonly lines: HTMLDivElement;
  private length = 10;
  private pellets = false;

  constructor(before: Element) {
    this.el = document.createElement('div');
    this.el.className = 'xhair';
    this.el.innerHTML = '<div class="xhair-lines"><i></i><i></i><i></i><i></i><u></u></div><b></b>';
    before.before(this.el);
    this.lines = this.el.querySelector('.xhair-lines')!;
  }

  setWeapon(def: WeaponDef): void {
    const reach = def.range.full;
    this.pellets = def.pellets > 1;
    this.length = this.pellets ? 5 : clamp(4 + reach * 0.2, 6, 16);
    this.el.dataset.shape = SHAPE[def.family];
    this.el.style.setProperty('--thick', `${reach < 20 ? 3 : 2}px`);
  }

  /**
   * @param spreadPx raggio della dispersione in pixel
   * @param ads quanto si sta mirando (0..1)
   * @param scope quanto si è dentro il cannocchiale (0..1): lì resta solo il puntino
   */
  update(s: { spreadPx: number; ads: number; scope: number; visible: boolean }): void {
    this.el.style.opacity = s.visible ? '1' : '0';
    // il cerchio dei pallini non si tocca: deve dire la verità su quanto si apre la rosata
    const gap = this.pellets ? clamp(s.spreadPx, 6, 260) : clamp(s.spreadPx, 5, 110);
    this.el.style.setProperty('--gap', `${gap.toFixed(1)}px`);
    this.el.style.setProperty('--len', `${(this.length * (1 - 0.5 * s.ads)).toFixed(1)}px`);
    this.lines.style.opacity = String((1 - 0.45 * s.ads) * (1 - s.scope));
    this.el.classList.toggle('aim', s.ads > 0.5);
  }
}
