/**
 * Messaggi tra il server LAN e i giocatori (JSON su WebSocket).
 *
 * Il server è autoritativo: simula la partita (movimento, armi, proiettili, danni, zona, bot).
 * Il client manda i suoi comandi, uno per passo a 60 Hz, numerati; prevede da solo il proprio
 * movimento e quando arriva un'istantanea si riallinea (riparte dallo stato del server e
 * rigioca i comandi non ancora confermati).
 */
import type { Grant } from '../supplies.js';
import type { MoveState } from '../movement.js';
import type { HitZone } from '../weapons/hitbox.js';
import type { Difficulty } from '../br/bot.js';

export const NET_PORT = 8080;
/** istantanee al secondo mandate dal server */
export const SNAPSHOT_HZ = 30;
/** giocatori veri collegati al massimo */
export const MAX_PLAYERS = 12;
/**
 * Quanti soldati in partita, giocatori più bot: si sceglie nella sala d'attesa.
 * I bot riempiono i posti che i giocatori lasciano liberi.
 */
export const MATCH_SIZES = [8, 12, 18, 24] as const;
export const DEFAULT_MATCH_SIZE = 12;
/** Un numero arrivato dalla rete diventa una delle misure ammesse (altrimenti quella normale). */
export const matchSize = (n: unknown): number => (MATCH_SIZES as readonly unknown[]).includes(n) ? (n as number) : DEFAULT_MATCH_SIZE;

/**
 * Durata della partita: allunga ogni fase della zona (attesa e restringimento).
 * Normale ≈ 3 minuti e mezzo, lunga ≈ 5 e mezzo, molto lunga ≈ 8.
 */
export type MatchLength = 'normale' | 'lunga' | 'lunghissima';
export const MATCH_PACE: Record<MatchLength, number> = { normale: 1, lunga: 1.6, lunghissima: 2.4 };
export const DEFAULT_MATCH_LENGTH: MatchLength = 'lunga';
export const matchLength = (v: unknown): MatchLength => (typeof v === 'string' && v in MATCH_PACE ? (v as MatchLength) : DEFAULT_MATCH_LENGTH);

/** Un comando del giocatore (nomi corti: ne partono 60 al secondo). */
export interface NetCmd {
  /** numero progressivo */
  s: number;
  f: number; // avanti
  r: number; // destra
  y: number; // yaw
  p: number; // pitch
  j: boolean; // salto
  c: boolean; // accovacciato
  a: boolean; // mira
  t: boolean; // grilletto
  l: boolean; // ricarica
  w: number; // slot dell'arma in mano
}


export interface LobbyPlayer {
  id: number;
  name: string;
  faction: string;
  /** in partita o in attesa della prossima */
  playing: boolean;
}

export type RoomState = 'lobby' | 'countdown' | 'playing' | 'results';

/** Modalità: tutti contro tutti o squadre (gli umani stanno nella stessa squadra, i bot formano le altre). */
export type TeamMode = 'solo' | 'squad2' | 'squad3' | 'squad4';
export const SQUAD_SIZE: Record<TeamMode, number> = { solo: 1, squad2: 2, squad3: 3, squad4: 4 };

// ------------------------------------------------------------------ client → server

export type ClientMsg =
  | { t: 'hello'; name: string; faction: string; loadout: string[] }
  | { t: 'start'; difficulty: Difficulty; mode: TeamMode; size: number; length: MatchLength }
  | { t: 'collect'; id:number }
  /** granata lanciata: punto di partenza e velocità (il server controlla che siano plausibili) */
  | { t: 'nade'; o: [number, number, number]; v: [number, number, number] }
  | { t: 'cmd'; list: NetCmd[] }
  /** preferenze del giocatore: `b` = caricatore che non finisce (modalità nascosta) */
  | { t: 'cfg'; b: boolean }
  | { t: 'loadout'; loadout: string[] }
  /** "ho colpito": il colpo lo vede chi spara, il server controlla che sia possibile e lo applica */
  | { t: 'hit'; target: number; zone: HitZone; dist: number };

// ------------------------------------------------------------------ server → client

/** Un soldato nell'istantanea: [id, x, y, z, vx, vy, vz, yaw, pitch, flags, arma, salute] */
export type NetSoldier = [number, number, number, number, number, number, number, number, number, number, string, number];

/** bit di `flags` */
export const F_ALIVE = 1;
export const F_GROUNDED = 2;
export const F_CROUCH = 4;
export const F_SLIDE = 8;

export interface NetZone {
  c: [number, number, number];
  n: [number, number, number];
  stage: 'wait' | 'shrink' | 'closed';
  left: number;
  dps: number;
}

export interface NetMe {
  move: MoveState;
  health: number;
  active: number;
  ammo: number;
  reserve: number;
  kills: number;
  /** granate in tasca */
  grenades: number;
}

export type NetEvent =
  | { e: 'shot'; s: number; w: string; o: [number, number, number]; d: [number, number, number][]; tr: boolean }
  | { e: 'impact'; p: [number, number, number]; n: [number, number, number]; su: string; o: number }
  | { e: 'hit'; v: number; a: number; dmg: number; z: HitZone | 'zona'; p: [number, number, number]; k: boolean; f: [number, number, number] }
  | { e: 'kill'; v: number; a: number; w: string; h: boolean; pl: number }
  | { e: 'reload'; s: number }
  | { e: 'end'; w: number; tm: number }
  | { e: 'nade'; i: number; s: number; p: [number, number, number]; v: [number, number, number] }
  | { e: 'blast'; i: number; s: number; p: [number, number, number] };

export interface RosterEntry {
  id: number;
  name: string;
  faction: string;
  bot: boolean;
  team: number;
}

export type ServerMsg =
  | { t: 'welcome'; id: number; address: string }
  | { t: 'lobby'; state: RoomState; players: LobbyPlayer[]; countdown: number; difficulty: Difficulty; mode: TeamMode; size: number; length: MatchLength }
  | { t: 'start'; seed: number; roster: RosterEntry[]; spawn: { pos: [number, number, number]; yaw: number }; loadout: string[] }
  | { t: 'snap'; time: number; ack: number; me: NetMe | null; sol: NetSoldier[]; zone: NetZone; alive: number }
  | { t: 'ev'; list: NetEvent[] }
  | { t: 'collected'; id:number; who:number; grant?:Grant }
  | { t: 'over'; winner: number };

export const v3 = (v: { x: number; y: number; z: number }): [number, number, number] => [
  Math.round(v.x * 1000) / 1000,
  Math.round(v.y * 1000) / 1000,
  Math.round(v.z * 1000) / 1000,
];
