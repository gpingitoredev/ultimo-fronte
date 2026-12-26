import { beforeAll, describe, expect, it } from 'vitest';
import {
  ARENA, ARENA_MOVEMENT, Arena, BotBrain, Match, NavGrid, PhysicsWorld, RUNNERS, RapierMotor, WEAPONS_BY_ID, WINDS, WIND_CENTER, avoidLava, buildQuattroventi, createMoveState,
  edgeRadius, initPhysics, inside, islandHeight, islandMesh, ride, stepMovement, windAt, type ArenaEvent,
} from '../src/index.js';

const still = { forward: 0, right: 0, yaw: 0, jump: false, crouch: false, aim: false };

describe('Quattroventi: la mappa', () => {
  const map = buildQuattroventi();
  let physics: PhysicsWorld, nav: NavGrid;
  beforeAll(async () => {
    await initPhysics();
    physics = new PhysicsWorld(map);
    nav = new NavGrid(map.terrain!.half, 2, avoidLava(physics.navProbe(), map.arena.lava));
  }, 60000);

  it('sempre uguale, con pezzi conosciuti e tutti sull’isola', () => {
    expect(buildQuattroventi().placements).toEqual(map.placements);
    for (const p of map.placements!) {
      expect(map.modules![p.m], p.m).toBeDefined();
      if (!p.m.startsWith('isolotto')) expect(inside(p.x, p.z), `${p.m} ${p.x} ${p.z}`).toBe(true);
    }
    expect(islandMesh().position.length % 9).toBe(0);
  });

  it('ogni territorio ha la sua quota, e fuori c’è il vuoto', () => {
    expect(islandHeight(0, -39)).toBeCloseTo(7, 0);
    expect(islandHeight(-14, 30)).toBeCloseTo(6, 0);
    expect(islandHeight(45, 0)).toBeGreaterThan(8);
    expect(islandHeight(edgeRadius(0) + 3, 0)).toBeLessThan(-50);
    expect(windAt(0, 0)).toBeNull();
    for (const w of WINDS) expect(windAt(WIND_CENTER[w].x, WIND_CENTER[w].z)).toBe(w);
  });

  it('dalla piazza si arriva a piedi in tutti e quattro i territori, senza passare sulla lava', () => {
    const from = nav.nearestWalkable(0, 11, 3);
    for (const [x, z] of [[-6, -38], [12, -40], [-14, 30], [14, 30], [0, 45], [-22, 0], [-36, 21], [30, -11], [44, 5], [36, 28]] as const) {
      const c = nav.nearestWalkable(x, z, 3);
      expect(c, `${x}, ${z}`).toBeGreaterThanOrEqual(0);
      expect(nav.findPath(from, c, 60000), `percorso fino a ${x}, ${z}`).not.toBeNull();
    }
    for (const i of nav.walkable) {
      const p = nav.point(i);
      expect(Math.hypot(p.x - 37, p.z) < 5 && p.y < 7.6).toBe(false);
    }
  });

  it('ogni soffio porta in un posto dove si sta in piedi', () => {
    for (const [i, j] of map.arena.jets.entries()) {
      const motor = new RapierMotor(physics, ARENA_MOVEMENT), m = createMoveState({ ...j.pos, y: j.pos.y + 0.05 });
      expect(ride(m, map.arena.jets), `soffio ${i}`).toBe(j);
      let t = 0;
      do { stepMovement(m, still, 1 / 60, ARENA_MOVEMENT, motor); t += 1 / 60; } while (!m.grounded && t < 6);
      motor.dispose();
      expect(m.grounded, `soffio ${i} atterra (y ${m.pos.y.toFixed(1)})`).toBe(true);
      const flown = Math.hypot(m.pos.x - j.pos.x, m.pos.z - j.pos.z);
      expect(flown + Math.abs(m.pos.y - j.pos.y), `soffio ${i}: da ${j.pos.x.toFixed(0)},${j.pos.z.toFixed(0)} a ${m.pos.x.toFixed(1)},${m.pos.y.toFixed(1)},${m.pos.z.toFixed(1)}`).toBeGreaterThan(4);
      const want = 2 * (j.vel.y / 24) * 0.6 * Math.hypot(j.vel.x, j.vel.z);
      expect(flown, `soffio ${i} si ferma prima`).toBeGreaterThan(want * 0.7);
    }
  });
});

describe('Quattroventi: le regole', () => {
  const map = buildQuattroventi();
  let physics: PhysicsWorld, nav: NavGrid;
  beforeAll(async () => {
    await initPhysics();
    physics = new PhysicsWorld(map);
    nav = new NavGrid(map.terrain!.half, 2, avoidLava(physics.navProbe(), map.arena.lava));
  }, 60000);
  const make = (bots: number, length?: number) => {
    const probe = physics.navProbe();
    const at = (x: number, z: number) => { const p = nav.point(nav.nearestWalkable(x, z, 8)); return { x: p.x, y: p.y + 0.1, z: p.z }; };
    const m = new Match({ raycast: (o, d, t) => physics.raycast(o, d, t), clear: probe.clear, nav, makeMotor: () => new RapierMotor(physics, ARENA_MOVEMENT), movement: ARENA_MOVEMENT },
      Array.from({ length: bots }, (_, i) => ({ id: i + 1, name: `B${i}`, faction: RUNNERS[i % 4]!.id, bot: 'veterano' as const, loadout: [...RUNNERS[i % 4]!.loadout], pos: at(Math.cos(i) * 25, Math.sin(i) * 25), yaw: 0 })),
      { x: 0, z: 0, r: 500 }, 9, undefined, 'arena');
    for (const s of m.soldiers) if (s.bot instanceof BotBrain) { s.bot.eager = true; s.bot.wake(); }
    return { m, a: new Arena(m, nav, map.arena, 4, length) };
  };

  it('i corridori hanno armi vere, uno per vento', () => {
    expect(new Set(RUNNERS.map((r) => r.wind)).size).toBe(4);
    for (const r of RUNNERS) for (const w of r.loadout) expect(WEAPONS_BY_ID.has(w), w).toBe(true);
  });

  it('punti, serie e burrasca', () => {
    const { m, a } = make(3);
    const kill = (head: boolean) => { m.get(2)!.guarded = false; m.damage(2, 999, 1, head ? 'head' : 'torso', m.get(2)!.move.pos, 'X'); a.step(1 / 60); m.events.length = 0; };
    kill(true);
    expect(a.tally.get(1)!.score).toBe(150);
    expect(a.tally.get(2)!.deaths).toBe(1);
    m.respawn(2, { x: 0, y: 0.1, z: 11 }, 0);
    a.storm = windAt(m.get(1)!.move.pos.x, m.get(1)!.move.pos.z);
    kill(false);
    expect(a.tally.get(1)!.score).toBe(150 + 200);
    m.respawn(2, { x: 0, y: 0.1, z: 11 }, 0);
    a.storm = null;
    kill(false);
    // terza di fila: bonus della serie
    expect(a.tally.get(1)!.score).toBe(150 + 200 + 150);
    m.dispose();
  });

  it('chi cade rinasce, protetto per un attimo, in un punto percorribile', () => {
    const { m, a } = make(2);
    m.damage(2, 999, 1, 'torso', m.get(2)!.move.pos, 'X');
    const seen: ArenaEvent[] = [];
    for (let i = 0; i < 60 * (ARENA.respawn + 0.2); i++) { a.step(1 / 60); m.events.length = 0; seen.push(...a.events.splice(0)); }
    expect(seen.some((e) => e.type === 'respawn' && e.id === 2)).toBe(true);
    expect(m.get(2)!.alive).toBe(true);
    expect(m.damage(2, 50, 1, 'torso', m.get(2)!.move.pos)).toBeNull();
    m.dispose();
  });

  it('chi scende sotto il ciglio è caduto: niente sporgenze su cui restare fermi', () => {
    const { m, a } = make(1);
    Object.assign(m.get(1)!.move.pos, { x: -5, y: ARENA.abyss - 0.1, z: 47 });
    m.step(1 / 60);
    a.step(1 / 60);
    expect(m.get(1)!.alive).toBe(false);
    m.dispose();
  });

  it('la lava scotta e spinge in aria', () => {
    const { m, a } = make(1);
    Object.assign(m.get(1)!.move.pos, { x: 37, y: 7.2, z: 0 });
    a.step(1 / 60);
    expect(m.get(1)!.health).toBeLessThan(100);
    expect(m.get(1)!.move.vel.y).toBeGreaterThan(8);
    m.dispose();
  });

  it('una partita intera di soli bot: si combatte ovunque e a un certo punto finisce', () => {
    const { m, a } = make(8, 60);
    const visited = new Set<string>(), count: Record<string, number> = {};
    for (let i = 0; i < 60 * 61; i++) {
      m.step(1 / 60);
      a.step(1 / 60);
      m.events.length = 0;
      for (const e of a.events.splice(0)) count[e.type] = (count[e.type] ?? 0) + 1;
      if (i % 30 === 0) for (const s of m.soldiers) if (s.alive) visited.add(windAt(s.move.pos.x, s.move.pos.z) ?? 'rosa');
    }
    expect(a.over).toBe(true);
    expect(visited.size).toBe(5);
    const kills = a.table.reduce((n, t) => n + t.kills, 0), falls = a.table.reduce((n, t) => n + t.deaths, 0);
    // i bot stanno alla larga dal vuoto e dalla lava: quasi tutte le cadute sono duelli persi
    expect(falls - kills, JSON.stringify(count)).toBeLessThanOrEqual(2);
    expect(kills, JSON.stringify(count)).toBeGreaterThan(5);
    m.dispose();
  }, 60000);
});
