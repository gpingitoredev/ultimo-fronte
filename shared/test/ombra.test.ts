/** Modalità nascosta, lato server: con il caricatore che non finisce si spara senza mai ricaricare. */
import { beforeAll, describe, expect, it } from 'vitest';
import { NavGrid } from '../src/br/navgrid.js';
import { buildNormandy } from '../src/maps/normandia/index.js';
import { PhysicsWorld, initPhysics } from '../src/physics/world.js';

beforeAll(async () => {
  await initPhysics();
});

describe('colpi infiniti', () => {
  it('il caricatore resta pieno e gli spari superano la sua capienza; senza, si ferma', async () => {
    const { Match, spreadSpawns } = await import('../src/br/match.js');
    const { RapierMotor } = await import('../src/physics/world.js');
    const { createMovementParams } = await import('../src/config/movement.js');
    const { Rng } = await import('../src/maps/borgo/rng.js');
    const map = buildNormandy();
    const phys = new PhysicsWorld(map);
    const probe = phys.navProbe(map.terrain!.seaLevel);
    const nav = new NavGrid(map.terrain!.half, 2, probe);
    const movement = createMovementParams();
    const circle = { x: 0, z: -5, r: 78 };
    const [p, q] = spreadSpawns(nav, 2, new Rng(3), circle, 32, (a, b) => phys.segmentClear(a, b));
    const world = { raycast: phys.raycast.bind(phys), clear: probe.clear, nav, makeMotor: () => new RapierMotor(phys, movement), movement };
    const match = new Match(world, [p!, q!, { x: p!.x + 40, y: p!.y, z: p!.z }].map((pos, i) => ({ id: i + 1, name: `G${i}`, faction: 'us', bot: null, remote: true, loadout: ['assaultrifle_2', 'pistol_1'], pos, yaw: 0 })), circle, 3);
    const shooter = match.get(1)!, normal = match.get(2)!;
    shooter.bottomless = true;
    const mag = shooter.weapons[0]!.def.magazine;
    const shots = new Map<number, number>();
    const reloads = new Map<number, number>();
    const cmd = { move: { forward: 0, right: 0, yaw: 0, jump: false, crouch: false, aim: false }, yaw: 0, pitch: 0.3, trigger: true, ads: false, reload: true, slot: 0 };
    // 8 secondi di grilletto premuto (e ricarica chiesta a ogni passo)
    for (let i = 1; i <= 8 * 60; i++) {
      match.applyCommand(1, i, cmd, 1 / 60);
      match.applyCommand(2, i, { ...cmd, reload: false }, 1 / 60);
      for (const e of match.events) {
        if (e.type === 'shot') shots.set(e.shooter, (shots.get(e.shooter) ?? 0) + 1);
        if (e.type === 'reload') reloads.set(e.soldier, (reloads.get(e.soldier) ?? 0) + 1);
      }
      match.events.length = 0;
    }
    expect(shots.get(1)!).toBeGreaterThan(mag * 2);
    expect(shooter.weapons[0]!.ammo).toBe(mag);
    // mai una ricarica, anche se chiesta; chi non ce l'ha deve ricaricare e spara meno
    expect(reloads.get(1) ?? 0).toBe(0);
    expect(reloads.get(2) ?? 0).toBeGreaterThan(0);
    expect(shots.get(2)!).toBeLessThan(shots.get(1)!);
    expect(normal.weapons[0]!.reserve).toBeLessThan(normal.weapons[0]!.def.reserve);
    match.dispose();
  }, 60000);
});
