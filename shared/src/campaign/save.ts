/**
 * Progressi della campagna. Qui solo la forma dei dati e le regole; dove scriverli lo decide il client.
 * Un salvataggio illeggibile o di un'altra versione vale come nuovo: non deve mai bloccare il gioco.
 */
import type { Difficulty } from '../br/bot.js';
import { WEAPONS_BY_ID } from '../config/weapons.js';

export const SAVE_VERSION = 1;

export interface Checkpoint {
  mission: string;
  /** indice del tratto da cui ripartire */
  stage: number;
  /** nome del tratto: se la missione cambia, un vecchio salvataggio non riparte dal punto sbagliato */
  id?: string;
  difficulty: Difficulty;
  weapons: { id: string; ammo: number; reserve: number }[];
  kills: number;
  time: number;
}

export interface CampaignSave {
  v: typeof SAVE_VERSION;
  checkpoint: Checkpoint | null;
  /** missioni finite, con il risultato migliore */
  completed: Record<string, { kills: number; time: number }>;
}

export const emptySave = (): CampaignSave => ({ v: SAVE_VERSION, checkpoint: null, completed: {} });

export const withCheckpoint = (s: CampaignSave, checkpoint: Checkpoint): CampaignSave => ({ ...s, checkpoint });

export function withCompleted(s: CampaignSave, mission: string, r: { kills: number; time: number }): CampaignSave {
  const old = s.completed[mission];
  return { ...s, checkpoint: null, completed: { ...s.completed, [mission]: !old || r.time < old.time ? r : old } };
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function validCheckpoint(c: unknown): c is Checkpoint {
  return obj(c) && typeof c.mission === 'string' && num(c.stage) && num(c.kills) && num(c.time)
    && (c.difficulty === 'recluta' || c.difficulty === 'veterano' || c.difficulty === 'eroe')
    && Array.isArray(c.weapons) && c.weapons.length > 0
    && c.weapons.every((w) => obj(w) && typeof w.id === 'string' && WEAPONS_BY_ID.has(w.id) && num(w.ammo) && num(w.reserve));
}

export function parseSave(text: string | null): CampaignSave {
  const out = emptySave();
  try {
    const d: unknown = JSON.parse(text ?? '');
    if (!obj(d) || d.v !== SAVE_VERSION) return out;
    if (validCheckpoint(d.checkpoint)) out.checkpoint = d.checkpoint;
    if (obj(d.completed)) for (const [id, r] of Object.entries(d.completed)) if (obj(r) && num(r.kills) && num(r.time)) out.completed[id] = { kills: r.kills, time: r.time };
  } catch {
    // testo non leggibile: si riparte da capo
  }
  return out;
}
