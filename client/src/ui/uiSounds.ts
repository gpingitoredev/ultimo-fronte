/**
 * Suoni dell'interfaccia: passaggio del mouse, clic, indietro, avvio.
 * Un solo ascoltatore per tutta la pagina: vale per menu, pausa, armeria e risultati
 * senza toccare ogni pulsante.
 */
import type { Sfx } from '../audio/sfx';

const CLICKABLE = 'button, a.coast-link, input[type=range]';
const AREAS = '.uf-menu, .results, .armory, .lan';

export function installUiSounds(sfx: Sfx): void {
  let lastHover: Element | null = null;
  document.addEventListener('pointerover', (e) => {
    const t = (e.target as Element).closest?.(CLICKABLE);
    if (!t || t === lastHover || !t.closest(AREAS) || (t as HTMLButtonElement).disabled) return;
    lastHover = t;
    sfx.uiHover();
  });
  document.addEventListener('pointerout', (e) => {
    if (lastHover && e.relatedTarget instanceof Node && lastHover.contains(e.relatedTarget)) return;
    if ((e.target as Element).closest?.(CLICKABLE) === lastHover) lastHover = null;
  });
  document.addEventListener(
    'click',
    (e) => {
      const t = (e.target as Element).closest?.(CLICKABLE);
      if (!t || !t.closest(AREAS) || (t as HTMLButtonElement).disabled) return;
      const el = t as HTMLElement;
      // avvio di una partita: l'arma viene armata
      if (el.dataset.mode || el.dataset.r === 'again' || el.dataset.a === 'resume') sfx.uiStart();
      else if (el.dataset.a === 'quit' || el.dataset.r === 'menu') sfx.uiBack();
      else sfx.uiClick();
    },
    true,
  );
}
