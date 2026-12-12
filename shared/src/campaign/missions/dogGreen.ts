/**
 * Missione 1: Dog Green, 6 giugno 1944, ore 6:30 (docs/campagna/PROGETTO.md).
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
  landing: { lines: ['m1_04', 'm1_05', 'm1_06', 'm1_07', 'm1_08'] },
  blast: 'piana',
  loss: { mate: 15, stage: 'piana', from: { x: 30, z: 4.5 }, to: { x: 31, z: 15 }, line: 'm1_20', after: ['m1_21', 'm1_22'], gun: 'est' },
  // la compagnia A: chi è sbarcato dagli altri mezzi
  extras: [
    { x: -14, z: -143, path: [[-14, -131.5], [-22, -109.5], [-28, -57.5]], wait: 1 },
    { x: -9, z: -145, path: [[-6, -113.5], [-4, -92]], wait: 6 },
    { x: 33, z: -142, path: [[36, -122.5], [28, -107.5], [22, -61.5], [24, -18]], wait: 2 },
    { x: 38, z: -144, path: [[50, -111.5], [46, -57.5]], wait: 9 },
    { x: 24, z: -142, path: [[20, -129.5], [14, -110.5], [9, -48.5], [8, -17]], wait: 4 },
    { x: -2, z: -143, path: [[4, -132.5], [-6, -113.5], [2, -59.5], [-2, -18.5]], wait: 13 },
  ],
  fallen: [{ x: 16, z: -138, yaw: 0.6 }, { x: -3, z: -124, yaw: 2.1 }, { x: 25, z: -97, yaw: 3.6 }, { x: 5, z: -70, yaw: 1.2 }, { x: 13, z: -38, yaw: 4.4 }, { x: -12, z: -22, yaw: 2.8 }],
  closing: {
    lines: ['m1_27', 'm1_28', 'm1_29'],
    caption: 'Quel giorno la compagnia A del 116º Reggimento fu messa fuori combattimento in circa quindici minuti. Le stime delle perdite arrivano a due uomini su tre.',
    from: [44, 35.5, 113], to: [30, 46, 96], look: [2, 0, -150],
  },
  stages: [
    { id: 'acqua', tip: 'Corri al riparo segnato in verde. Dietro gli ostacoli tieni premuto C per accovacciarti.', start: { x: 8, z: -148.5, yaw: Math.PI }, objective: 'Raggiungi gli ostacoli', goal: { type: 'reach', area: { x: 10, z: -118, r: 9 } }, lines: ['m1_09'] },
    { id: 'sabbia', tip: 'Vai da un riparo verde al successivo. Parti quando la mitragliatrice smette di sparare.', start: { x: 10, z: -116, yaw: Math.PI }, objective: 'Raggiungi il muro', goal: { type: 'reach', area: { x: 10, z: -4, r: 7 } }, lines: ['m1_11', 'm1_12'] },
    {
      id: 'muro', tip: 'Sotto il muro stai basso: tieni premuto C mentre cammini.', checkpoint: 'Al muro', start: { x: 10, z: -4, yaw: -Math.PI / 2 }, objective: 'Segui il muro verso est, chinato',
      goal: { type: 'reach', area: { x: 17, z: -4, r: 3 } }, lines: ['m1_13', 'm1_14'], limitZ: -2,
    },
    {
      id: 'ferito', tip: 'Vai dal ferito e premi E. Portandolo vai piano: parti quando non sparano.', start: { x: 17, z: -4, yaw: 0 }, objective: 'Aiuta Whitlock a portare il ferito al muro',
      goal: { type: 'carry', from: { x: 18, z: -14, r: 2.4 }, to: { x: 20, z: -2.6, r: 2.2 } }, lines: ['m1_15'], limitZ: -2,
      posts: [{ id: 14, x: 19.3, z: -13.4 }],
      cues: [{ at: 0, lines: ['m1_16'], posts: [{ id: 14, x: 21.5, z: -2.6 }] }],
    },
    {
      id: 'varco', tip: 'Tieni premuto il tasto destro e spara ai segni rossi sul bordo: se colpisci vicino, smettono.', checkpoint: 'Davanti al varco', start: { x: 20, z: -3.4, yaw: Math.PI }, objective: 'Copri Carter: spara alle postazioni sul bordo',
      goal: { type: 'hold', area: { x: 20, z: -4, r: 6 }, seconds: 15 }, lines: ['m1_17'], limitZ: -2,
      posts: [{ id: 13, x: 29, z: -2 }, { id: 15, x: 23.5, z: -2.4 }],
      cues: [{ at: 11.5, lines: ['m1_18'], posts: [{ id: 13, x: 18, z: -2.4 }] }],
    },
    {
      id: 'piana', tip: 'Passa dal varco e corri verso il fumo: lì dentro non ti vedono.', checkpoint: 'Il varco è aperto', start: { x: 22, z: -4, yaw: Math.PI }, objective: 'Attraversa la piana fino al fumo',
      goal: { type: 'reach', area: { x: 50, z: 64, r: 7 } }, lines: ['m1_19'],
    },
    {
      id: 'scarpata', tip: 'Sali nel fumo. La mitragliatrice è più in alto, sulla destra: prendila di fianco.', checkpoint: 'Sotto la scarpata', start: { x: 50, z: 62, yaw: Math.PI }, objective: 'Sali e prendi la mitragliatrice',
      goal: { type: 'eliminate', group: 'postazione' }, lines: ['m1_23'],
      enemies: [
        { group: 'postazione', x: 40, z: 112, loadout: ['uf_vire', 'uf_orne'], guard: 4 },
      ],
    },
    {
      id: 'cima', tip: 'I tedeschi sono nella trincea. Premi F per mandare avanti la squadra, poi avanza.', checkpoint: 'Postazione presa', start: { x: 40, z: 106, yaw: Math.PI }, objective: 'Libera la trincea',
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
