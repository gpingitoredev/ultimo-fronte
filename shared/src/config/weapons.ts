/**
 * TUTTE le armi e i loro valori, in un unico file.
 *
 * Ogni famiglia ha dei valori di base (FAMILY); ogni arma li eredita e cambia
 * solo quello che la distingue (WEAPONS in fondo al file).
 * Unità: danno in punti vita (vita totale 100), distanze in metri, tempi in secondi,
 * angoli in gradi, velocità in m/s.
 *
 * Modelli: pacchetto "Ultimate Gun Pack" di Quaternius (CC0), convertiti da
 * tools/blender/build_weapons.py.
 */

export type WeaponFamily = 'pistola' | 'revolver' | 'mitra' | 'fucile_assalto' | 'carabina' | 'bullpup' | 'semiautomatico' | 'fucile_pompa' | 'doppietta' | 'precisione';
export type FireMode = 'auto' | 'semi' | 'bolt' | 'pump' | 'break';
export type SoundKind = 'pistol' | 'revolver' | 'smg' | 'rifle' | 'dmr' | 'shotgun' | 'sniper';

export interface WeaponDef {
  id: string;
  name: string;
  family: WeaponFamily;
  slot: 'primaria' | 'secondaria';
  mode: FireMode;
  /** danno per colpo (per pallino, nei fucili a pompa) */
  damage: number;
  headMul: number;
  limbMul: number;
  pellets: number;
  /** colpi al minuto */
  rpm: number;
  magazine: number;
  reserve: number;
  reloadTime: number;
  /** ricarica a caricatore vuoto (bisogna anche armare) */
  reloadEmptyTime: number;
  /** fucili a pompa: si caricano un colpo alla volta */
  reloadPerShell: number;
  /** danno pieno fino a `full`, poi cala fino a `minMul` a `zero` metri */
  range: { full: number; zero: number; minMul: number };
  bulletSpeed: number;
  /** caduta del proiettile (m/s²) */
  gravity: number;
  /** dispersione in gradi */
  spread: { hip: number; ads: number; move: number; air: number; perShot: number; max: number; recovery: number };
  /** rinculo in gradi: verticale, laterale (±), recupero (°/s), arretramento visivo (m) */
  recoil: { pitch: number; yaw: number; recovery: number; kickBack: number; adsMul: number };
  /** mira: ingrandimento, tempo per mirare, cannocchiale */
  ads: { zoom: number; time: number; scope: boolean };
  /** moltiplicatore di velocità di movimento */
  moveMul: number;
  /** tempo per estrarre l'arma */
  drawTime: number;
  sound: { kind: SoundKind; pitch: number; volume: number };
  /** scala del lampo alla volata */
  flash: number;
  /** ogni quanti colpi un tracciante ben visibile */
  tracerEvery: number;
  /** file del modello in /models/weapons/ */
  model: string;
}

type Base = Omit<WeaponDef, 'id' | 'name' | 'model' | 'family'>;

const FAMILY: Record<WeaponFamily, Base> = {
  pistola: {
    slot: 'secondaria', mode: 'semi', damage: 30, headMul: 2.0, limbMul: 0.8, pellets: 1, rpm: 420, magazine: 9, reserve: 54,
    reloadTime: 1.35, reloadEmptyTime: 1.6, reloadPerShell: 0, range: { full: 15, zero: 50, minMul: 0.55 },
    bulletSpeed: 360, gravity: 9.8,
    spread: { hip: 1.2, ads: 0.25, move: 1.0, air: 3, perShot: 0.5, max: 3, recovery: 8 },
    recoil: { pitch: 2.4, yaw: 0.6, recovery: 18, kickBack: 0.035, adsMul: 0.7 },
    ads: { zoom: 1.15, time: 0.14, scope: false }, moveMul: 1.0, drawTime: 0.3,
    sound: { kind: 'pistol', pitch: 1, volume: 0.8 }, flash: 0.7, tracerEvery: 3,
  },
  revolver: {
    slot: 'secondaria', mode: 'semi', damage: 52, headMul: 2.0, limbMul: 0.8, pellets: 1, rpm: 170, magazine: 6, reserve: 36,
    reloadTime: 2.4, reloadEmptyTime: 2.4, reloadPerShell: 0, range: { full: 20, zero: 60, minMul: 0.6 },
    bulletSpeed: 400, gravity: 9.8,
    spread: { hip: 1.4, ads: 0.2, move: 1.2, air: 3.5, perShot: 1.2, max: 3.5, recovery: 6 },
    recoil: { pitch: 6.0, yaw: 1.2, recovery: 14, kickBack: 0.06, adsMul: 0.75 },
    ads: { zoom: 1.2, time: 0.17, scope: false }, moveMul: 0.98, drawTime: 0.35,
    sound: { kind: 'revolver', pitch: 1, volume: 1 }, flash: 1.0, tracerEvery: 1,
  },
  mitra: {
    slot: 'primaria', mode: 'auto', damage: 20, headMul: 1.6, limbMul: 0.85, pellets: 1, rpm: 820, magazine: 32, reserve: 160,
    reloadTime: 2.0, reloadEmptyTime: 2.5, reloadPerShell: 0, range: { full: 14, zero: 45, minMul: 0.5 },
    bulletSpeed: 390, gravity: 9.8,
    spread: { hip: 2.0, ads: 0.55, move: 0.8, air: 3, perShot: 0.22, max: 3.5, recovery: 9 },
    recoil: { pitch: 0.75, yaw: 0.45, recovery: 12, kickBack: 0.018, adsMul: 0.65 },
    ads: { zoom: 1.25, time: 0.17, scope: false }, moveMul: 0.98, drawTime: 0.4,
    sound: { kind: 'smg', pitch: 1, volume: 0.85 }, flash: 0.8, tracerEvery: 3,
  },
  fucile_assalto: {
    slot: 'primaria', mode: 'auto', damage: 27, headMul: 1.8, limbMul: 0.85, pellets: 1, rpm: 640, magazine: 30, reserve: 150,
    reloadTime: 2.3, reloadEmptyTime: 2.8, reloadPerShell: 0, range: { full: 30, zero: 90, minMul: 0.6 },
    bulletSpeed: 710, gravity: 9.8,
    spread: { hip: 2.4, ads: 0.25, move: 1.0, air: 4, perShot: 0.25, max: 3.5, recovery: 8 },
    recoil: { pitch: 1.05, yaw: 0.5, recovery: 11, kickBack: 0.022, adsMul: 0.6 },
    ads: { zoom: 1.45, time: 0.22, scope: false }, moveMul: 0.94, drawTime: 0.5,
    sound: { kind: 'rifle', pitch: 1, volume: 1 }, flash: 1.0, tracerEvery: 3,
  },
  carabina: {
    slot: 'primaria', mode: 'auto', damage: 25, headMul: 1.8, limbMul: 0.85, pellets: 1, rpm: 750, magazine: 30, reserve: 150,
    reloadTime: 2.1, reloadEmptyTime: 2.6, reloadPerShell: 0, range: { full: 26, zero: 80, minMul: 0.6 },
    bulletSpeed: 760, gravity: 9.8,
    spread: { hip: 2.2, ads: 0.22, move: 0.9, air: 4, perShot: 0.22, max: 3.2, recovery: 9 },
    recoil: { pitch: 0.85, yaw: 0.4, recovery: 12, kickBack: 0.02, adsMul: 0.6 },
    ads: { zoom: 1.45, time: 0.2, scope: false }, moveMul: 0.96, drawTime: 0.45,
    sound: { kind: 'rifle', pitch: 1.12, volume: 0.95 }, flash: 0.9, tracerEvery: 3,
  },
  bullpup: {
    slot: 'primaria', mode: 'auto', damage: 24, headMul: 1.8, limbMul: 0.85, pellets: 1, rpm: 800, magazine: 30, reserve: 150,
    reloadTime: 2.6, reloadEmptyTime: 3.0, reloadPerShell: 0, range: { full: 24, zero: 75, minMul: 0.6 },
    bulletSpeed: 740, gravity: 9.8,
    spread: { hip: 2.0, ads: 0.25, move: 0.8, air: 3.5, perShot: 0.24, max: 3.4, recovery: 9 },
    recoil: { pitch: 0.8, yaw: 0.5, recovery: 12, kickBack: 0.018, adsMul: 0.6 },
    ads: { zoom: 1.4, time: 0.19, scope: false }, moveMul: 0.97, drawTime: 0.45,
    sound: { kind: 'rifle', pitch: 1.2, volume: 0.9 }, flash: 0.85, tracerEvery: 3,
  },
  semiautomatico: {
    slot: 'primaria', mode: 'semi', damage: 46, headMul: 2.0, limbMul: 0.85, pellets: 1, rpm: 330, magazine: 10, reserve: 70,
    reloadTime: 2.4, reloadEmptyTime: 2.9, reloadPerShell: 0, range: { full: 45, zero: 130, minMul: 0.7 },
    bulletSpeed: 820, gravity: 9.8,
    spread: { hip: 2.6, ads: 0.08, move: 1.4, air: 5, perShot: 0.6, max: 3, recovery: 7 },
    recoil: { pitch: 3.0, yaw: 0.7, recovery: 12, kickBack: 0.04, adsMul: 0.65 },
    ads: { zoom: 1.8, time: 0.25, scope: false }, moveMul: 0.93, drawTime: 0.55,
    sound: { kind: 'dmr', pitch: 1, volume: 1.05 }, flash: 1.15, tracerEvery: 1,
  },
  fucile_pompa: {
    slot: 'primaria', mode: 'pump', damage: 12, headMul: 1.5, limbMul: 0.9, pellets: 9, rpm: 70, magazine: 6, reserve: 30,
    reloadTime: 0, reloadEmptyTime: 0, reloadPerShell: 0.48, range: { full: 7, zero: 28, minMul: 0.25 },
    bulletSpeed: 380, gravity: 9.8,
    spread: { hip: 5.5, ads: 4.2, move: 0.5, air: 1, perShot: 0, max: 0, recovery: 10 },
    recoil: { pitch: 6.5, yaw: 1.5, recovery: 12, kickBack: 0.075, adsMul: 0.8 },
    ads: { zoom: 1.15, time: 0.2, scope: false }, moveMul: 0.95, drawTime: 0.5,
    sound: { kind: 'shotgun', pitch: 1, volume: 1.1 }, flash: 1.4, tracerEvery: 1,
  },
  doppietta: {
    slot: 'primaria', mode: 'break', damage: 13, headMul: 1.5, limbMul: 0.9, pellets: 10, rpm: 280, magazine: 2, reserve: 24,
    reloadTime: 2.0, reloadEmptyTime: 2.0, reloadPerShell: 0, range: { full: 6, zero: 22, minMul: 0.2 },
    bulletSpeed: 360, gravity: 9.8,
    spread: { hip: 7.0, ads: 5.5, move: 0.5, air: 1, perShot: 0, max: 0, recovery: 10 },
    recoil: { pitch: 8.0, yaw: 2.0, recovery: 11, kickBack: 0.09, adsMul: 0.85 },
    ads: { zoom: 1.1, time: 0.18, scope: false }, moveMul: 0.99, drawTime: 0.4,
    sound: { kind: 'shotgun', pitch: 0.9, volume: 1.2 }, flash: 1.6, tracerEvery: 1,
  },
  precisione: {
    slot: 'primaria', mode: 'bolt', damage: 92, headMul: 2.5, limbMul: 0.8, pellets: 1, rpm: 48, magazine: 5, reserve: 30,
    reloadTime: 3.0, reloadEmptyTime: 3.6, reloadPerShell: 0, range: { full: 120, zero: 400, minMul: 0.8 },
    bulletSpeed: 850, gravity: 9.8,
    spread: { hip: 6.0, ads: 0.0, move: 3.0, air: 8, perShot: 0, max: 0, recovery: 10 },
    recoil: { pitch: 7.0, yaw: 1.0, recovery: 9, kickBack: 0.08, adsMul: 0.6 },
    ads: { zoom: 4.0, time: 0.33, scope: true }, moveMul: 0.9, drawTime: 0.6,
    sound: { kind: 'sniper', pitch: 1, volume: 1.25 }, flash: 1.3, tracerEvery: 1,
  },
};

type Tweak = Partial<Omit<Base, 'range' | 'spread' | 'recoil' | 'ads' | 'sound'>> & {
  range?: Partial<Base['range']>;
  spread?: Partial<Base['spread']>;
  recoil?: Partial<Base['recoil']>;
  ads?: Partial<Base['ads']>;
  sound?: Partial<Base['sound']>;
};

function weapon(model: string, name: string, family: WeaponFamily, t: Tweak = {}): WeaponDef {
  const b = FAMILY[family];
  return {
    ...b,
    ...t,
    id: model,
    name,
    family,
    model,
    range: { ...b.range, ...t.range },
    spread: { ...b.spread, ...t.spread },
    recoil: { ...b.recoil, ...t.recoil },
    ads: { ...b.ads, ...t.ads },
    sound: { ...b.sound, ...t.sound },
  } as WeaponDef;
}

/** Catalogo base da 40 voci, conservato sulle altre mappe. */
export const WEAPONS: readonly WeaponDef[] = [
  // --- pistole
  weapon('pistol_1', 'Pistola d’ordinanza', 'pistola'),
  weapon('pistol_2', 'Pistola da ufficiale', 'pistola', { damage: 31, rpm: 400, sound: { pitch: 0.95 } }),
  weapon('pistol_3', 'Pistola pesante', 'pistola', { damage: 38, rpm: 330, magazine: 8, recoil: { pitch: 3.4 }, sound: { pitch: 0.85, volume: 0.95 } }),
  weapon('pistol_4', 'Pistola a raffica', 'pistola', { mode: 'auto', damage: 19, rpm: 900, magazine: 18, reserve: 90, recoil: { pitch: 1.3, yaw: 0.9 }, spread: { perShot: 0.35, max: 4 }, sound: { pitch: 1.15 } }),
  weapon('pistol_5', 'Pistola compatta', 'pistola', { damage: 26, rpm: 480, magazine: 10, reloadTime: 1.2, moveMul: 1.03, sound: { pitch: 1.15 } }),
  weapon('pistol_6', 'Pistola a canna lunga', 'pistola', { damage: 34, range: { full: 22, zero: 65 }, spread: { ads: 0.15 }, bulletSpeed: 420, sound: { pitch: 0.92 } }),
  // --- revolver
  weapon('revolver_1', 'Revolver da cavalleria', 'revolver'),
  weapon('revolver_2', 'Revolver Magnum', 'revolver', { damage: 62, rpm: 140, recoil: { pitch: 7.5 }, sound: { pitch: 0.88, volume: 1.1 } }),
  weapon('revolver_3', 'Revolver con mirino', 'revolver', { damage: 58, spread: { ads: 0.1 }, ads: { zoom: 1.35 }, range: { full: 28, zero: 75 } }),
  weapon('revolver_4', 'Revolver tascabile', 'revolver', { damage: 44, rpm: 210, reloadTime: 2.1, recoil: { pitch: 4.5 }, moveMul: 1.03, sound: { pitch: 1.12 } }),
  weapon('revolver_5', 'Revolver d’ordinanza', 'revolver', { damage: 48, rpm: 190 }),
  // --- mitra
  weapon('submachinegun_1', 'Mitra compatto', 'mitra', { rpm: 900, damage: 18, magazine: 30, moveMul: 1.0, recoil: { yaw: 0.6 } }),
  weapon('submachinegun_2', 'Mitra con calcio', 'mitra', { rpm: 780, damage: 21, spread: { ads: 0.4 }, recoil: { pitch: 0.65 } }),
  weapon('submachinegun_3', 'Mitra a caricatore lungo', 'mitra', { rpm: 820, magazine: 40, reserve: 200, reloadTime: 2.3 }),
  weapon('submachinegun_4', 'Mitra tascabile', 'mitra', { rpm: 1000, damage: 17, magazine: 25, moveMul: 1.02, recoil: { pitch: 0.85, yaw: 0.7 }, sound: { pitch: 1.12 } }),
  weapon('submachinegun_5', 'Mitra pesante', 'mitra', { rpm: 700, damage: 23, range: { full: 18, zero: 55 }, moveMul: 0.96, sound: { pitch: 0.92 } }),
  // --- fucili d'assalto (calcio in legno)
  weapon('assaultrifle_1', 'Fucile d’assalto corto', 'fucile_assalto', { rpm: 680, damage: 26, moveMul: 0.96 }),
  weapon('assaultrifle_2', 'Fucile d’assalto', 'fucile_assalto'),
  weapon('assaultrifle_3', 'Fucile d’assalto pesante', 'fucile_assalto', { rpm: 600, damage: 29, magazine: 25, recoil: { pitch: 1.2 } }),
  weapon('assaultrifle_4', 'Fucile semiautomatico', 'semiautomatico'),
  weapon('assaultrifle_5', 'Fucile d’assalto pieghevole', 'fucile_assalto', { rpm: 660, moveMul: 0.96, spread: { hip: 2.2 } }),
  // --- carabine
  weapon('assaultrifle2_1', 'Carabina', 'carabina'),
  weapon('assaultrifle2_2', 'Carabina leggera', 'carabina', { rpm: 800, damage: 24, moveMul: 0.98 }),
  weapon('assaultrifle2_3', 'Carabina da tiratore', 'semiautomatico', { damage: 42, rpm: 380, magazine: 15, ads: { zoom: 1.7 } }),
  weapon('assaultrifle2_4', 'Carabina corta', 'carabina', { rpm: 820, damage: 23, range: { full: 20, zero: 65 }, moveMul: 1.0 }),
  // --- bullpup
  weapon('bullpup_1', 'Bullpup con impugnatura', 'bullpup', { recoil: { pitch: 0.7, yaw: 0.35 } }),
  weapon('bullpup_2', 'Bullpup compatto', 'bullpup', { rpm: 860, damage: 22, moveMul: 0.99 }),
  weapon('bullpup_3', 'Bullpup a canna lunga', 'bullpup', { rpm: 720, damage: 27, range: { full: 32, zero: 95 }, ads: { zoom: 1.6 } }),
  // --- fucili a pompa e doppietta
  weapon('shotgun_1', 'Fucile a pompa tattico', 'fucile_pompa', { magazine: 7 }),
  weapon('shotgun_2', 'Fucile a pompa da caccia', 'fucile_pompa', { pellets: 8, damage: 13, range: { full: 9, zero: 32 }, spread: { hip: 4.8, ads: 3.6 } }),
  weapon('shotgun_3', 'Fucile a pompa da trincea', 'fucile_pompa', { rpm: 80, magazine: 5 }),
  weapon('shotgun_4', 'Fucile a pompa leggero', 'fucile_pompa', { pellets: 8, rpm: 85, moveMul: 0.97 }),
  weapon('shotgun_shortstock', 'Fucile a pompa corto', 'fucile_pompa', { magazine: 5, spread: { hip: 6.2, ads: 5 }, moveMul: 0.98 }),
  weapon('shotgun_sawedoff', 'Doppietta a canne mozze', 'doppietta'),
  // --- fucili di precisione
  weapon('sniperrifle_1', 'Fucile di precisione', 'precisione'),
  weapon('sniperrifle_2', 'Fucile di precisione pesante', 'precisione', { damage: 105, rpm: 40, recoil: { pitch: 8 }, sound: { pitch: 0.9, volume: 1.35 } }),
  weapon('sniperrifle_3', 'Fucile di precisione leggero', 'precisione', { damage: 85, rpm: 55, ads: { time: 0.28 }, moveMul: 0.93 }),
  weapon('sniperrifle_4', 'Fucile da tiratore scelto', 'precisione', { mode: 'semi', damage: 70, rpm: 150, magazine: 10, reserve: 50, recoil: { pitch: 4.5 }, ads: { zoom: 3 }, sound: { kind: 'dmr' } }),
  weapon('sniperrifle_5', 'Fucile di precisione con bipiede', 'precisione', { damage: 110, rpm: 36, moveMul: 0.86, ads: { zoom: 5 } }),
  weapon('sniperrifle_6', 'Fucile di precisione da caccia', 'precisione', { damage: 88, rpm: 52, ads: { zoom: 3.5 } }),
];

// Modelli originali della Normandia. Ogni voce eredita un profilo di gioco
// esistente e ha un identificatore distinto, condiviso anche nelle partite LAN.
export const ATELIER44: readonly { id: string; name: string; base: string; finish: string }[] = [
  { id: 'uf_bocage', name: 'Bocage', base: 'assaultrifle2_1', finish: 'Noce e acciaio brunito' },
  { id: 'uf_vire', name: 'Vire', base: 'assaultrifle2_3', finish: 'Frassino e cuoio' },
  { id: 'uf_orage', name: 'Orage', base: 'submachinegun_1', finish: 'Lamiera grigioverde' },
  { id: 'uf_ecume', name: 'Écume', base: 'submachinegun_2', finish: 'Mogano e acciaio blu' },
  { id: 'uf_ronce', name: 'Ronce', base: 'submachinegun_5', finish: 'Rovere e tela militare' },
  { id: 'uf_vigie', name: 'Vigie', base: 'sniperrifle_1', finish: 'Noce scuro e stoffa oliva' },
  { id: 'uf_verger', name: 'Verger', base: 'shotgun_sawedoff', finish: 'Ciliegio e ottone' },
  { id: 'uf_orne', name: 'Orne', base: 'pistol_1', finish: 'Bachelite e acciaio' },
  { id: 'uf_aigle', name: 'Aigle', base: 'pistol_6', finish: 'Faggio e metallo fumé' },
  { id: 'uf_galet', name: 'Galet', base: 'revolver_4', finish: 'Palissandro e nichel' },
];

const registry = new Map(WEAPONS.map((w) => [w.id, w]));
for (const { id, name, base } of ATELIER44) {
  const parent = registry.get(base);
  if (!parent || registry.has(id)) throw new Error(`Modello non valido in Atelier 44 — ${id}`);
  registry.set(id, { ...parent, id, model: id, name });
}
// Mitragliatrice su treppiede delle postazioni: non si raccoglie e non compare in armeria.
// La mira e il ritmo li decide il mitragliere (campaign/emplacement.ts); qui contano dispersione e danno.
export const EMPLACED_GUN = 'uf_postazione';
registry.set(EMPLACED_GUN, {
  ...registry.get('submachinegun_5')!, id: EMPLACED_GUN, model: 'uf_ronce', name: 'Mitragliatrice',
  damage: 24, headMul: 1.4, rpm: 820, magazine: 5000, reserve: 5000, bulletSpeed: 760, moveMul: 1, tracerEvery: 2, flash: 1.4,
  range: { full: 260, zero: 420, minMul: 0.6 },
  spread: { hip: 0.34, ads: 0.34, move: 0, air: 0, perShot: 0, max: 0, recovery: 10 },
  recoil: { pitch: 0, yaw: 0, recovery: 30, kickBack: 0, adsMul: 1 },
  sound: { kind: 'rifle', pitch: 0.92, volume: 1.25 },
});

export const WEAPONS_BY_ID: ReadonlyMap<string, WeaponDef> = registry;

export function getWeapon(id: string): WeaponDef {
  const w = WEAPONS_BY_ID.get(id);
  if (!w) throw new Error(`arma sconosciuta: ${id}`);
  return w;
}

/** Equipaggiamento iniziale per le prove. */
export const DEFAULT_LOADOUT = ['assaultrifle_2', 'pistol_1'] as const;
