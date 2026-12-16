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

describe('partita affollata in LAN (24 soldati)', () => {
  it('ognuno ha una partenza sua, e il server regge 60 passi al secondo', async () => {
    const { Match, squadSpawns, randomLoadout } = await import('../src/br/match.js');
    const { RapierMotor } = await import('../src/physics/world.js');
    const { createMovementParams } = await import('../src/config/movement.js');
    const { Rng } = await import('../src/maps/borgo/rng.js');
    const { MATCH_SIZES, matchSize } = await import('../src/net/protocol.js');
    const size = Math.max(...MATCH_SIZES);
    expect(size).toBe(24);
    // dalla rete arriva qualsiasi cosa: solo le misure previste passano
    expect(matchSize(24)).toBe(24);
    expect(matchSize(999)).toBe(12);
    expect(matchSize('24')).toBe(12);
    const map = buildNormandy();
    const phys = new PhysicsWorld(map);
    const probe = phys.navProbe(map.terrain!.seaLevel);
    const nav = new NavGrid(map.terrain!.half, 2, probe);
    const movement = createMovementParams();
    const rng = new Rng(5);
    // tutti contro tutti: 24 squadre da uno, come fa il server
    const teams = Array.from({ length: size }, (_, i) => i);
    const spawns = squadSpawns(nav, teams, rng, { x: 0, z: 0, r: 71 }, (a, b) => phys.segmentClear(a, b));
    expect(spawns).toHaveLength(size);
    // nessuno parte addosso a un altro
    for (let i = 0; i < size; i++) {
      for (let j = i + 1; j < size; j++) expect(Math.hypot(spawns[i]!.x - spawns[j]!.x, spawns[i]!.z - spawns[j]!.z)).toBeGreaterThan(6);
    }
    const match = new Match(
      { raycast: (o, d, t) => phys.raycast(o, d, t), clear: probe.clear, nav, makeMotor: () => new RapierMotor(phys, movement), movement },
      spawns.map((p, i) => ({ id: 1000 + i, name: `B${i}`, faction: 'us', bot: 'veterano' as const, loadout: randomLoadout(rng, 'veterano'), pos: p, yaw: 0, team: teams[i] })),
      { x: 0, z: -4, r: 78 },
      5,
    );
    // 60 secondi di partita: il passo medio deve stare ben sotto 1/60 s (16,7 ms)
    const steps = 60 * 60;
    const t0 = performance.now();
    for (let i = 0; i < steps && match.winner === null; i++) {
      match.step(1 / 60);
      match.events.length = 0;
    }
    const perStep = (performance.now() - t0) / steps;
    expect(perStep, `${perStep.toFixed(2)} ms per passo`).toBeLessThan(8);
  }, 240000);
});

describe('partita a squadre', () => {
  it('niente fuoco amico, vince una squadra, la classifica è per squadra', async () => {
    const { Match, squadSpawns, randomLoadout } = await import('../src/br/match.js');
    const { RapierMotor } = await import('../src/physics/world.js');
    const { createMovementParams } = await import('../src/config/movement.js');
    const { Rng } = await import('../src/maps/borgo/rng.js');
    const map = buildNormandy();
    const phys = new PhysicsWorld(map);
    const probe = phys.navProbe(map.terrain!.seaLevel);
    const nav = new NavGrid(map.terrain!.half, 2, probe);
    const movement = createMovementParams();
    const rng = new Rng(21);
    const teams = Array.from({ length: 12 }, (_, i) => Math.floor(i / 3));
    const spawns = squadSpawns(nav, teams, rng, { x: 0, z: 0, r: 71 }, (a, b) => phys.segmentClear(a, b));
    // i compagni partono vicini
    for (let i = 0; i < 12; i += 3) expect(Math.hypot(spawns[i]!.x - spawns[i + 1]!.x, spawns[i]!.z - spawns[i + 1]!.z)).toBeLessThan(10);
    const match = new Match(
      { raycast: (o, d, t) => phys.raycast(o, d, t), clear: probe.clear, nav, makeMotor: () => new RapierMotor(phys, movement), movement },
      spawns.map((p, i) => ({ id: 10 + i, name: `B${i}`, faction: 'us', bot: 'veterano' as const, loadout: randomLoadout(rng, 'veterano'), pos: p, yaw: 0, team: teams[i] })),
      { x: 0, z: -5, r: 78 },
      21,
    );
    // un compagno non può ferire l'altro
    expect(match.damage(11, 50, 10, 'torso', spawns[1]!)).toBeNull();
    let friendly = 0;
    while (match.winner === null && match.time < match.zone.totalTime + 30) {
      match.step(1 / 60);
      for (const e of match.events) if (e.type === 'hit' && e.zone !== 'zona' && match.get(e.attacker)?.team === match.get(e.victim)?.team) friendly++;
      match.events.length = 0;
    }
    expect(friendly).toBe(0);
    expect(match.winnerTeam).not.toBeNull();
    const places = new Map<number, Set<number>>();
    for (const s of match.soldiers) places.set(s.team, (places.get(s.team) ?? new Set()).add(s.place));
    // tutti i membri di una squadra hanno la stessa posizione, e le posizioni sono 1..4
    for (const set of places.values()) expect(set.size).toBe(1);
    expect([...places.values()].map((s) => [...s][0]).sort()).toEqual([1, 2, 3, 4]);
  }, 240000);
});
