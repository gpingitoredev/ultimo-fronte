/**
 * Missione 1: Dog Green, 6 giugno 1944, ore 6:30 (docs/campagna/PROGETTO.md).
 * Per ora c'è il percorso con pochi difensori; compagni, mitragliatrici e scene arrivano nei passi 3 e 4.
 */
import type { Mission } from '../mission.js';
import { SQUAD } from '../squad.js';

export const DOG_GREEN: Mission = {
  id: 'dog_green',
  title: 'Dog Green',
  map: 'omaha',
  loadout: ['uf_bocage', 'uf_orne'],
  squad: SQUAD,
  // le stesse postazioni disegnate in maps/omaha/layout.ts; tutte guardano la spiaggia (yaw 0 = nord, il mare)
  guns: [
    { group: 'ovest', x: -38, z: 115.2, yaw: -0.15, arc: 0.95 },
    { group: 'ovest', x: -24, z: 115.8, yaw: -0.1, arc: 0.95 },
    { group: 'ovest', x: -8, z: 116.6, yaw: 0, arc: 0.95 },
    { group: 'postazione', x: 36, z: 104, yaw: 0.35, arc: 0.8 },
    { group: 'est', x: 66, z: 118.4, yaw: 0.3, arc: 0.8 },
  ],
  ghosts: [{ x: -55, z: -80, r: 34 }, { x: -20, z: -120, r: 26 }, { x: 60, z: -90, r: 32 }, { x: 35, z: -135, r: 24 }, { x: -70, z: -30, r: 22 }],
  stages: [
    { id: 'acqua', start: { x: 8, z: -152, yaw: Math.PI }, objective: 'Raggiungi gli ostacoli', goal: { type: 'reach', area: { x: 10, z: -118, r: 9 } }, lines: ['m1_09'] },
    { id: 'sabbia', start: { x: 10, z: -116, yaw: Math.PI }, objective: 'Raggiungi il muro', goal: { type: 'reach', area: { x: 10, z: -4, r: 7 } }, lines: ['m1_10', 'm1_11'] },
    { id: 'muro', checkpoint: 'Al muro', start: { x: 10, z: -4, yaw: -Math.PI / 2 }, objective: 'Segui il muro verso est, fino al varco', goal: { type: 'reach', area: { x: 30, z: -3, r: 4 } }, lines: ['m1_13', 'm1_14'] },
    { id: 'piana', checkpoint: 'Al varco', start: { x: 29, z: -4, yaw: Math.PI }, objective: 'Attraversa la piana fino al fumo', goal: { type: 'reach', area: { x: 50, z: 64, r: 7 } }, lines: ['m1_19'] },
    {
      id: 'scarpata', checkpoint: 'Sotto la scarpata', start: { x: 50, z: 62, yaw: Math.PI }, objective: 'Sali e prendi la mitragliatrice',
      goal: { type: 'eliminate', group: 'postazione' }, lines: ['m1_23'],
      enemies: [
        { group: 'postazione', x: 40, z: 112, loadout: ['uf_vire', 'uf_orne'], guard: 4 },
      ],
    },
    {
      id: 'cima', checkpoint: 'Postazione presa', start: { x: 40, z: 106, yaw: Math.PI }, objective: 'Libera la trincea',
      goal: { type: 'eliminate', group: 'trincea' }, lines: ['m1_24'],
      enemies: [
        { group: 'trincea', x: 48, z: 128, loadout: ['uf_ecume', 'uf_orne'], guard: 6 },
        { group: 'trincea', x: 60, z: 127, loadout: ['uf_vire', 'uf_orne'], guard: 6 },
        { group: 'trincea', x: 30, z: 128, loadout: ['uf_vire', 'uf_orne'], guard: 6 },
      ],
    },
  ],
  outro: ['m1_25', 'm1_26'],
};
