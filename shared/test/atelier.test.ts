import { describe, expect, it } from 'vitest';
import {
  ATELIER44, WEAPONS, buildNormandy, createWeaponState, getWeapon,
  grantFor, villageItems, villageLoadout,
} from '../src/index.js';

describe('Collezione originale della Normandia', () => {
  it('mantiene separati i dieci nuovi modelli, i nove classici e il catalogo base', () => {
    const ids = ATELIER44.map(({id}) => id);
    expect(new Set(ids).size).toBe(10);
    expect(new Set(villageItems).size).toBe(19);
    expect(WEAPONS.some(w => ids.includes(w.id))).toBe(false);
    expect(villageItems.filter(id => !ids.includes(id))).toHaveLength(9);
    for (const {id, name, base} of ATELIER44) {
      expect(getWeapon(id)).toEqual({ ...getWeapon(base), id, name, model: id });
    }
  });

  it('rende ogni nuovo modello selezionabile e raccoglibile nello stesso slot anche in rete', () => {
    const stored = new Set(buildNormandy().supplies!.map(p => p.item));
    for (const id of villageItems) {
      const inventory = ['assaultrifle_4', 'pistol_1'];
      const idx = getWeapon(id).slot === 'primaria' ? 0 : 1;
      if (id === inventory[idx]) inventory[idx] = idx ? 'uf_orne' : 'uf_bocage';
      const grant = grantFor(id, inventory.map(key => createWeaponState(getWeapon(key))), 0);
      expect(grant?.equip).toBe(id);
      inventory[idx] = id;
      expect(villageLoadout(inventory)).toEqual(inventory);
    }
    for (const {id} of ATELIER44) expect(stored.has(id), id).toBe(true);
    expect(villageLoadout(['uf_galet', 'uf_ecume'])).toEqual(villageLoadout());
  });
});
