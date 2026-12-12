import { beforeAll, describe, expect, it } from 'vitest';
import {
  Battery, BotBrain, DEFAULT_MOVEMENT, EMPLACED_GUN, GunnerBrain, Match, NavGrid, PhysicsWorld, RapierMotor, Rng, SKILLS, SQUAD, Squad, buildOmaha, coverSpots, getMission, initPhysics, omahaHeight,
  type CoverSpot, type Vec3,
} from '../src/index.js';

describe('squadra', () => {
  const map = buildOmaha();
  const guns = getMission('dog_green')!.guns!;
  let physics: PhysicsWorld, nav: NavGrid, covers: CoverSpot[];
  const at = (x: number, z: number) => ({ x, y: omahaHeight(x, z) + 0.05, z });
  beforeAll(async () => {
    await initPhysics();
    physics = new PhysicsWorld(map);
    nav = new NavGrid(map.terrain!.half, 2, physics.navProbe(0));
    covers = coverSpots(map, nav, guns.map((g): Vec3 => ({ ...at(g.x, g.z), y: omahaHeight(g.x, g.z) + 1.6 })), physics.navProbe(0), (a, b) => physics.segmentClear(a, b));
  }, 60000);

  const setup = (x: number, z: number, armed = false) => {
    const probe = physics.navProbe(0);
    const m = new Match(
      { raycast: (o, d, t) => physics.raycast(o, d, t), clear: probe.clear, nav, makeMotor: () => new RapierMotor(physics, DEFAULT_MOVEMENT), movement: DEFAULT_MOVEMENT },
      [{ id: 1, name: 'Tom', faction: 'us', bot: null, team: 1, loadout: ['uf_bocage'], pos: at(x, z), yaw: Math.PI, sturdy: true }], { x: 0, z: 0, r: 500 }, 3, undefined, 'campaign',
    );
    const squad = new Squad(m, nav, covers, 1);
    SQUAD.forEach((d, i) => {
      const brain = new BotBrain(SKILLS.veterano, new Rng(i + 5), i);
      m.addSoldier({ id: d.id, name: d.name, faction: 'us', bot: 'veterano', brain, team: 1, loadout: d.loadout, pos: at(x - 4 + i * 2, z - 3), yaw: Math.PI, sturdy: true, armor: 0.2, punch: 0.3 });
      squad.add(d.id, brain, d.medic);
    });
    if (armed) {
      const battery = new Battery('veterano', 1, []);
      guns.forEach((g, i) => m.addSoldier({ id: 100 + i, name: 'MG', faction: 'de', bot: 'veterano', brain: new GunnerBrain(g, battery, new Rng(i)), team: 2, loadout: [EMPLACED_GUN], pos: at(g.x, g.z), yaw: g.yaw }));
    }
    return { m, squad };
  };
  const run = (s: ReturnType<typeof setup>, seconds: number, each?: (t: number) => void) => {
    for (let i = 0; i < seconds * 60; i++) {
      each?.(i / 60);
      s.m.step(1 / 60);
      s.squad.step(1 / 60, { x: 10, z: -4 }, true);
      s.m.events.length = 0;
    }
  };
  const mates = (s: ReturnType<typeof setup>) => SQUAD.map((d) => s.m.get(d.id)!);

  it('la spiaggia ha ripari veri, dall’acqua al muro', () => {
    const beach = covers.filter((c) => Math.abs(c.x - 8) < 30 && c.z < -8);
    expect(beach.length).toBeGreaterThan(14);
    // mai più di una ventina di metri allo scoperto tra un riparo e il successivo, avanzando
    const zs = [-125, ...beach.map((c) => c.z).sort((a, b) => a - b), -4];
    for (let i = 1; i < zs.length; i++) expect(zs[i]! - zs[i - 1]!, `tra z ${zs[i - 1]} e ${zs[i]}`).toBeLessThan(20);
  });

  it('segue chi gioca e si mette al riparo', () => {
    const s = setup(8, -112);
    run(s, 6);
    const lead = s.m.get(1)!.move.pos;
    Object.assign(lead, at(8, -80));
    run(s, 14);
    for (const k of mates(s)) expect(Math.hypot(k.move.pos.x - lead.x, k.move.pos.z - lead.z), k.name).toBeLessThan(19);
    // nessuno occupa il posto di un altro
    const p = mates(s).map((k) => k.move.pos);
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) expect(Math.hypot(p[i]!.x - p[j]!.x, p[i]!.z - p[j]!.z)).toBeGreaterThan(0.6);
    s.m.dispose();
  });

  it('«avanti lì»: va al punto indicato e ci resta', () => {
    const s = setup(8, -112);
    s.squad.order = { type: 'go', x: 10, z: -78 };
    run(s, 14);
    for (const k of mates(s)) expect(Math.hypot(k.move.pos.x - 10, k.move.pos.z + 78), k.name).toBeLessThan(19);
    s.m.dispose();
  });

  it('sotto le mitragliatrici i compagni cadono al più feriti, e l’infermiere rialza chi gioca', () => {
    const s = setup(8, -100, true);
    run(s, 25);
    expect(mates(s).every((k) => k.alive)).toBe(true);
    s.m.dispose();

    const t = setup(8, -60);
    run(t, 3);
    t.m.damage(1, 500, -1, 'torso', at(8, -60));
    expect(t.m.get(1)!.down).toBe(true);
    expect(t.m.get(1)!.alive).toBe(true);
    run(t, 9);
    expect(t.m.get(1)!.down).toBe(false);
    expect(t.m.get(1)!.health).toBeGreaterThan(60);
    t.m.dispose();
  });
});
