import type { Mission } from '../mission.js';
import { PROVA } from './prova.js';

export const MISSIONS: readonly Mission[] = [PROVA];
export const getMission = (id: string): Mission | undefined => MISSIONS.find((m) => m.id === id);
