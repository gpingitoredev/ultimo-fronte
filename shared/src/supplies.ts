import type { MapDef } from './maps/mapDef.js';
import type { Vec3 } from './math.js';
import type { WeaponState } from './weapons/weaponState.js';
import { ATELIER44, getWeapon } from './config/weapons.js';
import { Rng } from './maps/borgo/rng.js';
import { GRENADE } from './weapons/grenade.js';

/** Selezione stilistica per la Normandia. Gli altri scenari conservano il catalogo completo. */
const originals = (slot: 'primaria' | 'secondaria') =>
  ATELIER44.map(({ id }) => id).filter(id => getWeapon(id).slot === slot);
const main = [...originals('primaria'), 'assaultrifle2_1', 'assaultrifle_4', 'submachinegun_2', 'shotgun_3', 'shotgun_2', 'sniperrifle_6'];
const side = [...originals('secondaria'), 'pistol_1', 'revolver_1', 'revolver_5'];
export const villageItems: readonly string[] = [...main, ...side];
export function villageLoadout(ids: readonly string[] = [], rng?: Rng): string[] {
  return [main, side].map((set, i) => (set.includes(ids[i]!) ? ids[i]! : rng ? rng.pick(set) : set[0]!));
}
export type Supply = NonNullable<MapDef['supplies']>[number];
export interface Grant {
  equip?: string;
  reserves: number[];
  label: string;
  /** cassa medica: punti vita ridati */
  heal?: number;
  /** cassa di granate: quante se ne prendono */
  grenades?: number;
}

/** Cassa medica e cassa di granate (le altre contengono armi o munizioni). */
export const MEDKIT = 'medkit';
export const GRENADES = 'grenades';
/** Vita ridata da una cassa medica. */
export const MEDKIT_HEAL = 60;
/** Granate in una cassa. */
export const GRENADE_CRATE = 2;

/** Quello che serve sapere di chi apre la cassa, oltre alle armi. */
export interface Carrier {
  health: number;
  grenades: number;
}
/** Senza dati: vita piena e tasche piene (le casse mediche e di granate non danno niente). */
const FULL: Carrier = { health: 100, grenades: GRENADE.max };

const isCrate = (item: string) => item === 'ammo' || item === 'store' || item === MEDKIT || item === GRENADES;

export function reachable(p: Supply, feet: Vec3, eye: number, clear: (a: Vec3, b: Vec3) => boolean): boolean {
  const pos = p.pos;
  return (
    Math.abs(pos.y - feet.y) < 1.07 &&
    Math.hypot(pos.x - feet.x, pos.z - feet.z) <= 2.35 &&
    clear({ ...feet, y: feet.y + eye }, { ...pos, y: pos.y + 0.47 })
  );
}

/** Anteprima senza effetti collaterali, valida anche per la decisione del server. */
export function grantFor(item: string, slots: readonly WeaponState[], active: number, who: Carrier = FULL): Grant | null {
  const reserves = slots.map((w) => w.reserve);
  if (item === MEDKIT) {
    const heal = Math.min(MEDKIT_HEAL, Math.floor(100 - who.health));
    return heal > 0 ? { reserves, heal, label: `+${heal} vita` } : null;
  }
  if (item === GRENADES) {
    const n = Math.min(GRENADE_CRATE, GRENADE.max - who.grenades);
    return n > 0 ? { reserves, grenades: n, label: `+${n} granate` } : null;
  }
  if (!isCrate(item)) {
    if (!villageItems.includes(item)) return null;
    const def = getWeapon(item);
    const slot = def.slot === 'primaria' ? 0 : 1;
    if (!slots[slot] || slots[slot]!.def.id === item) return null;
    reserves[slot] = def.reserve;
    return { equip: item, reserves, label: def.name };
  }
  let added = 0;
  for (let i = 0; i < slots.length; i++) {
    const w = slots[i]!;
    if (item === 'ammo' && active !== i) continue;
    const n = Math.max(0, Math.min(w.def.reserve - w.reserve, item === 'ammo' ? w.def.magazine * 2 : w.def.reserve));
    reserves[i]! += n;
    added += n;
  }
  return added ? { reserves, label: `+${added} munizioni` } : null;
}

/** Un solo vincitore per cassa. La posizione è sempre quella simulata, mai quella inviata. */
export function claimSupply(
  list: readonly Supply[],
  used: Set<number>,
  id: number,
  feet: Vec3,
  eye: number,
  clear: (a: Vec3, b: Vec3) => boolean,
  slots: readonly WeaponState[],
  active: number,
  who: Carrier = FULL,
): Grant | null {
  if (!Number.isInteger(id) || used.has(id)) return null;
  const p = list[id];
  if (!p || !reachable(p, feet, eye, clear)) return null;
  const grant = grantFor(p.item, slots, active, who);
  if (grant) used.add(id);
  return grant;
}
