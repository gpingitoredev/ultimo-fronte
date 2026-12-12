/** Consigli a chi gioca la campagna: guarda la situazione e sceglie una frase sola, la più urgente. */

import { tr } from '../i18n';

export interface Situation {
  health: number;
  /** almeno una mitragliatrice ha la linea di tiro libera su di noi */
  exposed: boolean;
  /** una mitragliatrice ci ha scelto come bersaglio: sta arrivando, o sta sparando */
  aimed: 'no' | 'warn' | 'beat';
  crouching: boolean;
  /** metri dal riparo più vicino (Infinity = nessuno) */
  cover: number;
  ammo: number;
  magazine: number;
  reserve: number;
  reloading: boolean;
  carrying: boolean;
  /** la postazione che ci mira è a portata del nostro fucile */
  inRange: boolean;
  /** consiglio del tratto, dalla scheda della missione */
  stage: string;
}

export interface Advice {
  text: string;
  urgent: boolean;
}

export function advise(s: Situation): Advice {
  const now = (text: string) => ({ text, urgent: true }), calm = (text: string) => ({ text, urgent: false });
  if (s.aimed !== 'no' && s.exposed) {
    if (s.carrying) return now(tr('Ti mirano: continua a tirare, il muro è vicino.'));
    if (s.inRange) return now(tr('Ti mirano! Spara al segno rosso più grande, o abbassati con C.'));
    if (s.cover < 2.2 && !s.crouching) return now(tr('Accovacciati subito: tieni premuto C.'));
    return now(s.cover < 40 ? tr('Ti stanno mirando! Corri al riparo verde e tieni premuto C.') : tr('Ti stanno mirando! Non fermarti, cambia direzione.'));
  }
  if (s.ammo === 0 && !s.reloading && s.reserve > 0) return now(tr('Caricatore vuoto: premi R.'));
  if (s.health < 45) return now(s.exposed ? tr('Sei ferito: mettiti al riparo, la vita torna da sola.') : tr('Sei ferito: resta qui qualche secondo, la vita torna da sola.'));
  if (s.aimed === 'beat') return calm(tr('Sei al riparo. Resta giù finché spara.'));
  if (s.reserve < s.magazine) return calm(tr('Pochi colpi: cerca una cassa di munizioni e premi E.'));
  if (s.ammo < s.magazine * 0.3 && !s.reloading && !s.exposed) return calm(tr('Sei al riparo: è il momento di ricaricare, premi R.'));
  return calm(tr(s.stage));
}
