import type { Mission } from '../mission.js';
import { DOG_GREEN } from './dogGreen.js';
import { PROVA } from './prova.js';

export const MISSIONS: readonly Mission[] = [DOG_GREEN, PROVA];
export const getMission = (id: string): Mission | undefined => MISSIONS.find((m) => m.id === id);
