import { beforeAll, describe, expect, it } from 'vitest';
import {
  Battery, DEFAULT_MOVEMENT, EMPLACED_GUN, GunnerBrain, Match, NavGrid, PhysicsWorld, RapierMotor, Rng, buildOmaha, initPhysics, omahaHeight,
  type Difficulty, type GunDef,
} from '../src/index.js';

/** Postazione vera della mappa contro un uomo sulla spiaggia. */
const GUN: GunDef = { group: 'mg', x: -8, z: 116.6, yaw: 0, arc: 0.9 };

describe('mitragliatrici', () => {
  const map = buildOmaha();
  let physics: PhysicsWorld, nav: NavGrid;
  beforeAll(async () => {
    await initPhysics();
    physics = new PhysicsWorld(map);
    nav = new NavGrid(map.terrain!.half, 2, physics.navProbe(0));
  }, 60000);

  const setup = (x: number, z: number, crouch: boolean, difficulty: Difficulty, guns = [GUN], ease = 1) => {
    const probe = physics.navProbe(0);
    const at = (px: number, pz: number) => ({ x: px, y: omahaHeight(px, pz) + 0.05, z: pz });
    const m = new Match(
      { raycast: (o, d, t) => physics.raycast(o, d, t), clear: probe.clear, nav, makeMotor: () => new RapierMotor(physics, DEFAULT_MOVEMENT), movement: DEFAULT_MOVEMENT },
      [{ id: 1, name: 'Tom', faction: 'us', bot: null, team: 1, loadout: ['uf_bocage'], pos: at(x, z), yaw: Math.PI }], { x: 0, z: 0, r: 500 }, 3, undefined, 'campaign',
    );
    m.get(1)!.move.crouching = crouch;
    const battery = new Battery(difficulty, 1, [], ease);
    const brains = guns.map((g, i) => {
      const brain = new GunnerBrain(g, battery, new Rng(40 + i));
      m.addSoldier({ id: 100 + i, name: 'MG', faction: 'de', bot: difficulty, brain, team: 2, loadout: [EMPLACED_GUN], pos: at(g.x, g.z), yaw: g.yaw });
      return brain;
    });
    return { m, brains };
  };
  /** Primo colpo sparato, primo colpo a segno, morte (secondi; Infinity = mai). */
  const run = (s: ReturnType<typeof setup>, seconds: number, move?: (t: number) => void) => {
    const r = { shot: Infinity, hit: Infinity, dead: Infinity };
    for (let i = 0; i < seconds * 60; i++) {
      move?.(i / 60);
      s.m.step(1 / 60);
      for (const e of s.m.events.splice(0)) {
        if (e.type === 'shot') r.shot = Math.min(r.shot, s.m.time);
        if (e.type === 'hit' && e.victim === 1) r.hit = Math.min(r.hit, s.m.time);
        if (e.type === 'kill' && e.victim === 1) r.dead = Math.min(r.dead, s.m.time);
      }
    }
    s.m.dispose();
    return r;
  };

  it('avvisa prima di colpire, ma chi resta fermo allo scoperto muore', () => {
    for (const [d, warn] of [['recluta', 1.5], ['veterano', 1.1], ['eroe', 0.8]] as const) {
      const r = run(setup(6, -70, false, d, [-38, -24, -8].map((x) => ({ ...GUN, x, z: 116 }))), 60);
      expect(r.shot, d).toBeLessThan(6);
      expect(r.hit - r.shot, `${d}: preavviso`).toBeGreaterThan(warn);
      // la recluta viene ferita ma ha il tempo di ripararsi; salendo di livello restare fermi costa la vita
      expect(r.hit, d).toBeLessThan(30);
      if (d !== 'recluta') expect(r.dead, d).toBeLessThan(d === 'veterano' ? 60 : 20);
    }
  });

  it('chi è accovacciato dietro un riccio o sotto il muro non viene mai colpito', () => {
    const hog = map.placements!.find((p) => p.m === 'hedgehog' && Math.abs(p.x) < 20 && p.z > -50)!;
    // dalla parte opposta rispetto alla mitragliatrice
    const d = Math.hypot(hog.x - GUN.x, hog.z - GUN.z);
    expect(run(setup(hog.x + ((hog.x - GUN.x) / d) * 1.15, hog.z + ((hog.z - GUN.z) / d) * 1.15, true, 'eroe'), 25).hit).toBe(Infinity);
    expect(run(setup(10, -1.6, true, 'eroe'), 25).hit).toBe(Infinity);
  });

  it('solo alcune postazioni insieme puntano chi gioca, e dopo tante cadute diventano più lente', () => {
    const guns = [-38, -24, -8, 66].map((x) => ({ ...GUN, x, z: x === 66 ? 118.4 : 116 }));
    const s = setup(2, -70, false, 'eroe', guns);
    let most = 0;
    for (let i = 0; i < 60 * 12; i++) {
      s.m.get(1)!.health = 100;
      s.m.step(1 / 60);
      most = Math.max(most, s.brains.filter((b) => b.target === 1).length);
    }
    s.m.dispose();
    expect(most).toBe(2);
    const normal = new Battery('veterano', 1, []), eased = new Battery('veterano', 1, [], 1.5);
    expect(eased.rhythm.warn).toBeGreaterThan(normal.rhythm.warn);
    expect(eased.rhythm.onPrey).toBe(1);
  });
});
