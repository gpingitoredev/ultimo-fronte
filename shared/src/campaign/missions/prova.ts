/** Missione di prova sulla mappa attuale: serve a provare obiettivi, checkpoint e ripresa. */
import type { Mission } from '../mission.js';

export const PROVA: Mission = {
  id: 'prova',
  title: 'Prova sul campo',
  map: 'normandia',
  loadout: ['uf_bocage', 'uf_orne'],
  stages: [
    {
      id: 'spiaggia',
      tip: 'Segui il segno giallo. Corri con W, salta con Spazio, accovacciati con C.',
      start: { x: 0, z: 56, yaw: 0 },
      objective: 'Raggiungi il piede della gola',
      goal: { type: 'reach', area: { x: 0, z: 41, r: 5 } },
      lines: ['m1_09'],
    },
    {
      id: 'gola',
      tip: 'Tieni premuto il tasto destro per mirare. La squadra qui non c’è: usa i ripari.',
      checkpoint: 'Piede della gola',
      start: { x: 0, z: 42, yaw: 0 },
      objective: 'Elimina le sentinelle della gola',
      goal: { type: 'eliminate', group: 'sentinelle' },
      enemies: [
        { group: 'sentinelle', x: -5, z: 26, loadout: ['uf_vire', 'uf_orne'], guard: 5 },
        { group: 'sentinelle', x: 6, z: 22, loadout: ['uf_ecume', 'uf_orne'], guard: 5 },
        { group: 'sentinelle', x: 0, z: 15, loadout: ['uf_vire', 'uf_orne'], guard: 6 },
      ],
    },
    {
      id: 'salita',
      tip: 'Ricarica con R prima di salire.',
      checkpoint: 'Gola libera',
      start: { x: 0, z: 30, yaw: 0 },
      objective: 'Sali fino alla strada del villaggio',
      goal: { type: 'reach', area: { x: 0, z: 9, r: 6 } },
      lines: ['m1_11'],
    },
    {
      id: 'contrattacco',
      tip: 'Resta nella zona segnata e mettiti con le spalle a un muro.',
      checkpoint: 'Ingresso del villaggio',
      start: { x: 0, z: 10, yaw: 0 },
      objective: 'Resisti al contrattacco',
      goal: { type: 'hold', area: { x: 0, z: 9, r: 16 }, seconds: 45 },
      enemies: [
        { group: 'contrattacco', x: -14, z: -22, loadout: ['uf_ecume', 'uf_orne'] },
        { group: 'contrattacco', x: 12, z: -26, loadout: ['uf_vire', 'uf_orne'], delay: 6 },
        { group: 'contrattacco', x: 0, z: -34, loadout: ['uf_ecume', 'uf_orne'], delay: 16 },
        { group: 'contrattacco', x: -20, z: -14, loadout: ['uf_vire', 'uf_orne'], delay: 26 },
      ],
      lines: ['m1_25'],
    },
  ],
  outro: ['m1_26'],
};
