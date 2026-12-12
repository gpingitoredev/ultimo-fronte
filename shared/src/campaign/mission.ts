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
  | { type: 'hold'; area: Area; seconds: number }
  /** prendere qualcuno in `from` (tasto E) e portarlo in `to` */
  | { type: 'carry'; from: Area; to: Area };

/** Dove deve stare un compagno, qualunque sia l'ordine dato alla squadra. */
export interface MatePost {
  id: number;
  x: number;
  z: number;
}

/** Qualcosa che succede a metà di un obiettivo `hold` (dopo `at` secondi) o `carry` (quando si prende il ferito: `at` 0). */
export interface Cue {
  at: number;
  lines?: string[];
  posts?: MatePost[];
}

/** Un soldato della compagnia che attraversa la spiaggia per conto suo: può essere colpito. */
export interface ExtraDef {
  x: number;
  z: number;
  /** ripari successivi, fino all'ultimo */
  path: [number, number][];
  /** secondi prima di muoversi */
  wait: number;
}

/** La caduta di un compagno, decisa dalla storia. */
export interface LossDef {
  mate: number;
  /** tratto in cui succede: dai checkpoint successivi non c'è più */
  stage: string;
  /** dove aspetta e dove sta andando quando viene colpito */
  from: { x: number; z: number };
  to: { x: number; z: number };
  /** battuta che si interrompe, e quelle di chi resta */
  line: string;
  after: string[];
  /** gruppo della mitragliatrice che spara */
  gun: string;
}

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
  /** consiglio per chi gioca: che cosa fare, in una o due frasi */
  tip?: string;
  /** compagni con un posto fisso in questo tratto */
  posts?: MatePost[];
  cues?: Cue[];
  /** i compagni non vanno oltre questa z (a sud c'è il muro, ancora chiuso) */
  limitZ?: number;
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
  /** lo sbarco: la scena dentro la barca, con le battute, prima del primo tratto */
  landing?: { lines: string[] };
  /** entrando in questo tratto salta lo sbarramento della mappa (MapDef.actors.gate) */
  blast?: string;
  loss?: LossDef;
  /** il resto della compagnia, e chi è già caduto */
  extras?: ExtraDef[];
  fallen?: { x: number; z: number; yaw: number }[];
  /** ultima scena: battute della lettera e scritta con i fatti */
  closing?: { lines: string[]; caption: string; from: [number, number, number]; to: [number, number, number]; look: [number, number, number] };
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
    if (g.type !== 'eliminate' && (g.type === 'carry' ? [g.from, g.to] : [g.area]).some((a) => a.r <= 0)) errors.push(`${where}: area senza raggio`);
    for (const e of s.enemies ?? []) for (const id of e.loadout) if (!isWeapon(id)) errors.push(`${where}: arma sconosciuta ${id}`);
  }
  const ids = new Set(m.stages.map((s) => s.id)), mates = new Set((m.squad ?? []).map((d) => d.id));
  if (m.blast && !ids.has(m.blast)) errors.push(`${m.id}: lo scoppio è in un tratto che non c'è: ${m.blast}`);
  if (m.loss && (!ids.has(m.loss.stage) || !mates.has(m.loss.mate))) errors.push(`${m.id}: perdita senza tratto o compagno`);
  for (const s of m.stages) for (const p of [...(s.posts ?? []), ...(s.cues ?? []).flatMap((c) => c.posts ?? [])]) if (!mates.has(p.id)) errors.push(`${m.id}/${s.id}: compagno sconosciuto ${p.id}`);
  return errors;
}
