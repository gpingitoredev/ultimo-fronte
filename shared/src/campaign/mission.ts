/**
 * Scheda di una missione: solo dati. La regia (director.ts) la esegue, il client la mostra.
 *
 * Una missione è una fila di tratti. Ogni tratto ha un obiettivo; quando è raggiunto si passa al
 * successivo. Un tratto con `checkpoint` è un punto da cui si può ripartire.
 * Coordinate in metri sulla mappa (x est, z sud); l'altezza la trova il gioco.
 */
import type { GunDef } from './emplacement.js';
import type { MateDef } from './squad.js';

export interface Area {
  x: number;
  z: number;
  r: number;
}

export type Goal =
  /** arrivare in un punto */
  | { type: 'reach'; area: Area }
  /** eliminare tutti i nemici di un gruppo (definito nello stesso tratto) */
  | { type: 'eliminate'; group: string }
  /** restare in un'area per un certo tempo: fuori, il tempo si ferma */
  | { type: 'hold'; area: Area; seconds: number };

export interface EnemyDef {
  group: string;
  x: number;
  z: number;
  /** armi (id del catalogo) */
  loadout: string[];
  /** raggio della zona che sorveglia attorno al suo posto (m); se manca, dà la caccia a chi gioca */
  guard?: number;
  /** secondi di ritardo rispetto all'inizio del tratto */
  delay?: number;
}

export interface Stage {
  id: string;
  /** dove si riparte se si cade o si riprende da qui */
  start: { x: number; z: number; yaw: number };
  /** nome del checkpoint che si raggiunge entrando in questo tratto */
  checkpoint?: string;
  objective: string;
  goal: Goal;
  enemies?: EnemyDef[];
  /** battute del copione (id) dette entrando nel tratto */
  lines?: string[];
}

export interface Mission {
  id: string;
  title: string;
  map: string;
  /** armi iniziali */
  loadout: string[];
  stages: Stage[];
  /** battute dette alla fine */
  outro?: string[];
  /** compagni di squadra */
  squad?: readonly MateDef[];
  /** mitragliatrici fisse: sparano per tutta la missione, finché qualcuno non le prende */
  guns?: GunDef[];
  /** zone battute a vuoto dalle postazioni che non hanno bersagli */
  ghosts?: Area[];
}

/** Errori di scrittura di una scheda (vuoto = tutto bene). Lo usano i test su tutte le missioni. */
export function validateMission(m: Mission, isWeapon: (id: string) => boolean = () => true): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  if (!m.stages.length) errors.push(`${m.id}: nessun tratto`);
  for (const id of m.loadout) if (!isWeapon(id)) errors.push(`${m.id}: arma sconosciuta ${id}`);
  for (const s of m.stages) {
    const where = `${m.id}/${s.id}`;
    if (seen.has(s.id)) errors.push(`${where}: id ripetuto`);
    seen.add(s.id);
    const g = s.goal;
    if (g.type === 'eliminate' && ![...(s.enemies ?? []), ...(m.guns ?? [])].some((e) => e.group === g.group)) errors.push(`${where}: il gruppo "${g.group}" non è in questo tratto`);
    if (g.type !== 'eliminate' && g.area.r <= 0) errors.push(`${where}: area senza raggio`);
    for (const e of s.enemies ?? []) for (const id of e.loadout) if (!isWeapon(id)) errors.push(`${where}: arma sconosciuta ${id}`);
  }
  return errors;
}
