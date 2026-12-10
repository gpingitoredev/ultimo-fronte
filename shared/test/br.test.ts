import { beforeAll, describe, expect, it } from 'vitest';
import { Zone } from '../src/br/zone.js';
import { NavGrid } from '../src/br/navgrid.js';
import { buildNormandy } from '../src/maps/normandia/index.js';
import { PhysicsWorld, initPhysics } from '../src/physics/world.js';

beforeAll(async () => {
  await initPhysics();
});

describe('zona', () => {
  it('ogni nuovo cerchio sta tutto dentro il precedente e alla fine si chiude', () => {
    const z = new Zone({ x: 0, z: 0, r: 80 }, 7);
    let prev = { ...z.next };
    expect(Math.hypot(prev.x, prev.z) + prev.r).toBeLessThanOrEqual(80 + 1e-6);
    let t = 0;
    while (z.stage !== 'closed' && t < 2000) {
      z.step(0.5);
      t += 0.5;
      if (z.next.r !== prev.r || z.next.x !== prev.x) {
        // nuovo cerchio scelto: dentro quello attuale (che ora coincide col vecchio "next")
        expect(Math.hypot(z.next.x - z.current.x, z.next.z - z.current.z) + z.next.r).toBeLessThanOrEqual(z.current.r + 1e-6);
        prev = { ...z.next };
      }
    }
    expect(z.stage).toBe('closed');
    expect(t).toBeCloseTo(z.totalTime, 0);
    expect(z.current.r).toBeCloseTo(0, 5);
  });

  it('durante l’attesa non si muove, poi si restringe verso il cerchio successivo', () => {
    const z = new Zone({ x: 0, z: 0, r: 80 }, 3);
    z.step(10);
    expect(z.current.r).toBe(80);
    z.step(z.phaseDef.wait - 10 + z.phaseDef.shrink / 2);
    expect(z.stage).toBe('shrink');
    expect(z.current.r).toBeCloseTo((80 + z.next.r) / 2, 3);
  });

  it('dentro / fuori e danno che cresce con le fasi', () => {
    const z = new Zone({ x: 10, z: 0, r: 20 }, 1);
    expect(z.isInside(10, 19)).toBe(true);
    expect(z.isInside(10, 21)).toBe(false);
    expect(z.outside(40, 0)).toBeCloseTo(10);
    const first = z.dps;
    while (z.phase < 3) z.step(1);
    expect(z.dps).toBeGreaterThan(first);
  });

  it('stesso seme, stessa zona', () => {
    const a = new Zone({ x: 0, z: 0, r: 80 }, 42);
    const b = new Zone({ x: 0, z: 0, r: 80 }, 42);
    for (let i = 0; i < 400; i++) {
      a.step(0.7);
      b.step(0.7);
    }
    expect(a.current).toEqual(b.current);
    expect(a.next).toEqual(b.next);
  });
});

describe('griglia di navigazione della Normandia', () => {
  const map = buildNormandy();
  let grid: NavGrid;
  let phys: PhysicsWorld;
  let ms = 0;

  beforeAll(() => {
    phys = new PhysicsWorld(map);
    const t0 = performance.now();
    grid = new NavGrid(map.terrain!.half, 2, phys.navProbe(map.terrain!.seaLevel));
    ms = performance.now() - t0;
  });

  it('si costruisce in fretta e copre buona parte della mappa', () => {
    expect(ms).toBeLessThan(4000);
    // almeno metà delle celle percorribili (il resto: mare, edifici, siepi)
    expect(grid.walkable.length).toBeGreaterThan(grid.n * grid.n * 0.45);
  });

  it('dalla spiaggia si arriva in paese, e il percorso non attraversa ostacoli', () => {
    const from = { x: 0, y: map.terrain!.height(0, 54), z: 54 };
    const goal = grid.nearestWalkable(-2, -30);
    const probe = phys.navProbe(map.terrain!.seaLevel);
    const route = grid.route(from, goal, probe.clear);
    expect(route).not.toBeNull();
    let a = from;
    for (const p of route!) {
      expect(probe.clear(a.x, a.y, a.z, p.x, p.y, p.z)).toBe(true);
      a = p;
    }
    const last = route![route!.length - 1]!;
    expect(Math.hypot(last.x + 2, last.z + 30)).toBeLessThan(3);
  });

  it('nessuna cella percorribile in mare', () => {
    for (const i of grid.walkable) expect(grid.point(i).y).toBeGreaterThan(-0.4);
  });
});

describe('partita di soli bot', () => {
  it('i bot si muovono, combattono e la partita finisce con un vincitore', async () => {
    const { Match, spreadSpawns, randomLoadout } = await import('../src/br/match.js');
    const { RapierMotor } = await import('../src/physics/world.js');
    const { createMovementParams } = await import('../src/config/movement.js');
    const { Rng } = await import('../src/maps/borgo/rng.js');
    const map = buildNormandy();
    const phys = new PhysicsWorld(map);
    const probe = phys.navProbe(map.terrain!.seaLevel);
    const nav = new NavGrid(map.terrain!.half, 2, probe);
    const movement = createMovementParams();
    const rng = new Rng(11);
    const circle = { x: 0, z: -5, r: 78 };
    const spawns = spreadSpawns(nav, 12, rng, circle, 32, (a, b) => phys.segmentClear(a, b));
    expect(spawns.length).toBe(12);
    const match = new Match(
      { raycast: (o, d, t) => phys.raycast(o, d, t), clear: probe.clear, nav, makeMotor: () => new RapierMotor(phys, movement), movement },
      spawns.map((p, i) => ({ id: 10 + i, name: `Bot ${i}`, faction: 'us', bot: (['recluta', 'veterano', 'eroe'] as const)[i % 3], loadout: randomLoadout(rng, 'veterano'), pos: p, yaw: 0 })),
      circle,
      11,
    );
    const start = match.soldiers.map((s) => ({ ...s.move.pos }));
    let shots = 0, hits = 0;
    const kills: string[] = [];
    const dt = 1 / 60;
    while (match.winner === null && match.time < match.zone.totalTime + 30) {
      match.step(dt);
      for (const e of match.events) {
        if (e.type === 'shot') shots++;
        if (e.type === 'hit' && e.zone !== 'zona') hits++;
        if (e.type === 'kill') kills.push(e.weapon);
      }
      match.events.length = 0;
    }
    const moved = match.soldiers.map((s, i) => Math.hypot(s.move.pos.x - start[i]!.x, s.move.pos.z - start[i]!.z));
    expect(match.winner).not.toBeNull();
    expect(shots).toBeGreaterThan(50);
    expect(hits).toBeGreaterThan(10);
    // la maggior parte delle eliminazioni deve venire dai combattimenti, non dalla zona
    expect(kills.filter((k) => k !== 'zona').length).toBeGreaterThan(kills.length / 2);
    // si sono mossi davvero (mediana > 15 m)
    expect([...moved].sort((a, b) => a - b)[6]!).toBeGreaterThan(15);
    const places = match.soldiers.map((s) => s.place).sort((a, b) => a - b);
    expect(places).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  }, 240000);
});
