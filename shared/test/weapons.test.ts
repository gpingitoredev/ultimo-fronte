import { describe, expect, it } from 'vitest';
import { WEAPONS, getWeapon } from '../src/config/weapons.js';
import { Rng } from '../src/maps/borgo/rng.js';
import { fireBullet, stepBullet, type WorldHit } from '../src/weapons/ballistics.js';
import { raycastSoldier } from '../src/weapons/hitbox.js';
import {
  createWeaponState,
  currentSpread,
  damageAt,
  dirFromAngles,
  tickWeapon,
  type WeaponInput,
  type WeaponState,
} from '../src/weapons/weaponState.js';

const DT = 1 / 60;
const idle = (o: Partial<WeaponInput> = {}): WeaponInput => ({
  trigger: false, reload: false, ads: 0, moveFrac: 0, grounded: true, yaw: 0, pitch: 0, ...o,
});

function ready(id: string): WeaponState {
  const w = createWeaponState(getWeapon(id));
  w.drawing = 0;
  return w;
}

/** Simula `seconds` e conta i colpi sparati. */
function hold(w: WeaponState, seconds: number, input: Partial<WeaponInput>, rng = new Rng(1)) {
  let shots = 0;
  let pellets = 0;
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const ev = tickWeapon(w, idle(input), DT, rng);
    shots += ev.shots.length;
    for (const s of ev.shots) pellets += s.dirs.length;
  }
  return { shots, pellets };
}

describe('arsenale', () => {
  it('contiene tutte le 40 armi del pacchetto, con id unici e valori sensati', () => {
    expect(WEAPONS).toHaveLength(40);
    expect(new Set(WEAPONS.map((w) => w.id)).size).toBe(40);
    for (const w of WEAPONS) {
      expect(w.damage * w.pellets, w.id).toBeGreaterThan(15);
      expect(w.rpm, w.id).toBeGreaterThan(0);
      expect(w.magazine, w.id).toBeGreaterThan(0);
      expect(w.range.zero, w.id).toBeGreaterThan(w.range.full);
      expect(w.ads.zoom, w.id).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('cadenza e munizioni', () => {
  it('un’automatica rispetta i colpi al minuto', () => {
    const w = ready('assaultrifle_2'); // 640 rpm
    const { shots } = hold(w, 1, { trigger: true });
    expect(shots).toBeGreaterThanOrEqual(10);
    expect(shots).toBeLessThanOrEqual(11);
  });

  it('una semiautomatica spara un colpo per pressione', () => {
    const w = ready('pistol_1');
    expect(hold(w, 1, { trigger: true }).shots).toBe(1);
  });

  it('il fucile a pompa spara 9 pallini', () => {
    const w = ready('shotgun_1');
    expect(hold(w, 0.1, { trigger: true }).pellets).toBe(9);
  });

  it('a caricatore vuoto non spara e la ricarica lo riempie dalla riserva', () => {
    const w = ready('submachinegun_2');
    hold(w, 5, { trigger: true });
    expect(w.ammo).toBe(0);
    // la ricarica parte da sola: dopo il tempo di ricarica a vuoto il caricatore è pieno
    hold(w, w.def.reloadEmptyTime + 0.1, {});
    expect(w.ammo).toBe(w.def.magazine);
    expect(w.reserve).toBe(w.def.reserve - w.def.magazine);
  });

  it('il fucile a pompa ricarica un colpo alla volta', () => {
    const w = ready('shotgun_3');
    w.ammo = 1;
    tickWeapon(w, idle({ reload: true }), DT, new Rng(1));
    const t = w.def.reloadPerShell;
    hold(w, t * 1.3 + 0.05, {});
    expect(w.ammo).toBe(2);
    hold(w, t * 10, {});
    expect(w.ammo).toBe(w.def.magazine);
  });

  it('durante l’estrazione non si spara', () => {
    const w = createWeaponState(getWeapon('sniperrifle_1'));
    expect(hold(w, w.def.drawTime * 0.8, { trigger: true }).shots).toBe(0);
  });
});

describe('dispersione e rinculo', () => {
  it('mirare riduce la dispersione, muoversi e saltare la aumentano', () => {
    const w = ready('assaultrifle_2');
    const hip = currentSpread(w, { ads: 0, moveFrac: 0, grounded: true });
    const ads = currentSpread(w, { ads: 1, moveFrac: 0, grounded: true });
    const run = currentSpread(w, { ads: 0, moveFrac: 1, grounded: true });
    const air = currentSpread(w, { ads: 0, moveFrac: 0, grounded: false });
    expect(ads).toBeLessThan(hip);
    expect(run).toBeGreaterThan(hip);
    expect(air).toBeGreaterThan(hip);
  });

  it('il fucile di precisione mirato è perfettamente preciso', () => {
    const w = ready('sniperrifle_1');
    const ev = tickWeapon(w, idle({ trigger: true, ads: 1, yaw: 0.3, pitch: 0.1 }), DT, new Rng(5));
    const d = ev.shots[0]!.dirs[0]!;
    const e = dirFromAngles(0.3, 0.1);
    expect(d.x).toBeCloseTo(e.x, 6);
    expect(d.y).toBeCloseTo(e.y, 6);
    expect(d.z).toBeCloseTo(e.z, 6);
  });

  it('sparando la visuale sale e poi torna al centro', () => {
    const w = ready('assaultrifle_2');
    hold(w, 0.5, { trigger: true });
    expect(w.recoilPitch).toBeGreaterThan(2);
    hold(w, 2, {});
    expect(Math.abs(w.recoilPitch)).toBeLessThan(0.01);
  });

  it('mirando il rinculo è minore', () => {
    const a = ready('assaultrifle_2');
    const b = ready('assaultrifle_2');
    hold(a, 0.3, { trigger: true, ads: 0 });
    hold(b, 0.3, { trigger: true, ads: 1 });
    expect(b.recoilPitch).toBeLessThan(a.recoilPitch);
  });

  it('i pallini restano dentro il cono di dispersione', () => {
    const w = ready('shotgun_1');
    const ev = tickWeapon(w, idle({ trigger: true }), DT, new Rng(9));
    const spread = w.def.spread.hip;
    for (const d of ev.shots[0]!.dirs) {
      const ang = Math.acos(Math.min(1, -d.z)) * (180 / Math.PI);
      expect(ang).toBeLessThanOrEqual(spread + 1e-6);
    }
  });
});

describe('danni', () => {
  it('pieni da vicino, ridotti oltre la gittata, mai sotto il minimo', () => {
    const d = getWeapon('submachinegun_2');
    expect(damageAt(d, 5)).toBe(d.damage);
    expect(damageAt(d, (d.range.full + d.range.zero) / 2)).toBeLessThan(d.damage);
    expect(damageAt(d, 1000)).toBeCloseTo(d.damage * d.range.minMul);
  });

  it('il colpo alla testa del fucile di precisione uccide sempre', () => {
    const d = getWeapon('sniperrifle_3');
    expect(damageAt(d, 300) * d.headMul).toBeGreaterThanOrEqual(100);
  });
});

describe('zone del corpo', () => {
  const pose = { pos: { x: 0, y: 0, z: -10 }, yaw: 0, crouch: 0 };
  it('un raggio all’altezza degli occhi colpisce la testa', () => {
    expect(raycastSoldier({ x: 0, y: 1.67, z: 0 }, { x: 0, y: 0, z: -1 }, 50, pose)?.zone).toBe('head');
  });
  it('al petto colpisce il busto, alle ginocchia le gambe', () => {
    expect(raycastSoldier({ x: 0, y: 1.3, z: 0 }, { x: 0, y: 0, z: -1 }, 50, pose)?.zone).toBe('torso');
    expect(raycastSoldier({ x: 0, y: 0.5, z: 0 }, { x: 0, y: 0, z: -1 }, 50, pose)?.zone).toBe('legs');
  });
  it('accovacciato, sopra la testa non colpisce', () => {
    expect(raycastSoldier({ x: 0, y: 1.67, z: 0 }, { x: 0, y: 0, z: -1 }, 50, { ...pose, crouch: 1 })).toBeNull();
  });
  it('di lato manca', () => {
    expect(raycastSoldier({ x: 1, y: 1.3, z: 0 }, { x: 0, y: 0, z: -1 }, 50, pose)).toBeNull();
  });
});

describe('balistica', () => {
  const noWorld = () => null;
  it('il proiettile cade per gravità: a 400 m il fucile di precisione scende di oltre 1 m', () => {
    const b = fireBullet(getWeapon('sniperrifle_1'), 1, { x: 0, y: 10, z: 0 }, { x: 0, y: 0, z: -1 }, true);
    while (b.alive && -b.pos.z < 400) stepBullet(b, DT, noWorld, []);
    expect(10 - b.pos.y).toBeGreaterThan(1);
    expect(10 - b.pos.y).toBeLessThan(3);
  });

  it('colpisce un bersaglio lungo il tragitto e calcola il danno alla testa', () => {
    const def = getWeapon('assaultrifle_2');
    const b = fireBullet(def, 1, { x: 0, y: 1.67, z: 0 }, { x: 0, y: 0, z: -1 }, false);
    const target = { id: 7, pose: { pos: { x: 0, y: 0, z: -20 }, yaw: 0, crouch: 0 } };
    let res = null;
    for (let i = 0; i < 20 && !res; i++) res = stepBullet(b, DT, noWorld, [target]);
    expect(res?.kind).toBe('target');
    if (res?.kind === 'target') {
      expect(res.zone).toBe('head');
      expect(res.damage).toBeCloseTo(def.damage * def.headMul, 5);
    }
  });

  it('un muro ferma il proiettile prima del bersaglio', () => {
    const def = getWeapon('assaultrifle_2');
    const b = fireBullet(def, 1, { x: 0, y: 1.3, z: 0 }, { x: 0, y: 0, z: -1 }, false);
    const wall = (o: { z: number }, d: { z: number }, maxT: number): WorldHit | null => {
      const t = (o.z - -10) / -d.z;
      return t >= 0 && t <= maxT ? { t, point: { x: 0, y: 1.3, z: -10 }, normal: { x: 0, y: 0, z: 1 }, surface: 'stone' } : null;
    };
    let res = null;
    for (let i = 0; i < 20 && !res; i++) res = stepBullet(b, DT, wall as never, [{ id: 2, pose: { pos: { x: 0, y: 0, z: -20 }, yaw: 0, crouch: 0 } }]);
    expect(res?.kind).toBe('world');
  });
});
