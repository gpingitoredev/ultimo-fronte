import { beforeAll, describe, expect, it } from 'vitest';
import {
  BREACH_X, DEFAULT_MOVEMENT, NavGrid, OMAHA, PhysicsWorld, RapierMotor, buildOmaha, createMoveState, getMission, initPhysics, omahaHeight, stepMovement,
} from '../src/index.js';

describe('Dog Green', () => {
  const map = buildOmaha();
  let physics: PhysicsWorld, nav: NavGrid;
  beforeAll(async () => {
    await initPhysics();
    physics = new PhysicsWorld(map);
    nav = new NavGrid(map.terrain!.half, 2, physics.navProbe(map.terrain!.seaLevel));
  }, 60000);
  const cell = (x: number, z: number) => nav.nearestWalkable(x, z, 4);

  it('la stessa mappa ogni volta, con tutti i pezzi conosciuti', () => {
    expect(buildOmaha().placements).toEqual(map.placements);
    for (const p of map.placements!) expect(map.modules![p.m], p.m).toBeDefined();
  });

  it('si sbarca in acqua bassa, il muro è più alto di chi sta accovacciato e la scarpata è alta una trentina di metri', () => {
    const depth = OMAHA.sea - omahaHeight(8, -150.5);
    expect(depth).toBeGreaterThan(-0.2);
    expect(depth).toBeLessThan(1.4);
    expect(4.87 - omahaHeight(10, -2)).toBeGreaterThan(1.2);
    expect(omahaHeight(52, 130) - omahaHeight(52, 50)).toBeGreaterThan(25);
  });

  it('dalla riva alla trincea si arriva a piedi, e ogni tappa della missione è raggiungibile', () => {
    const stages = getMission('dog_green')!.stages;
    const points = stages.flatMap((s) => [[s.start.x, s.start.z], ...(s.goal.type === 'eliminate' ? s.enemies!.map((e) => [e.x, e.z]) : (s.goal.type === 'carry' ? [s.goal.from, s.goal.to] : [s.goal.area]).map((a) => [a.x, a.z]))]);
    const from = cell(10, -116);
    for (const [x, z] of points) {
      const c = cell(x!, z!);
      expect(c, `${x}, ${z}`).toBeGreaterThanOrEqual(0);
      const p = nav.point(c);
      expect(Math.hypot(p.x - x!, p.z - z!), `${x}, ${z}`).toBeLessThan(6);
      expect(nav.findPath(from, c, 60000), `percorso fino a ${x}, ${z}`).not.toBeNull();
    }
  });

  it('il muro non si scavalca, dal varco si passa davvero camminando', () => {
    const walk = (x: number) => {
      const motor = new RapierMotor(physics, DEFAULT_MOVEMENT);
      let s = createMoveState({ x, y: omahaHeight(x, -6) + 0.1, z: -6 });
      for (let i = 0; i < 60 * 4; i++) stepMovement(s, { forward: 1, right: 0, yaw: Math.PI, jump: i % 50 === 20, crouch: false, aim: false }, 1 / 60, DEFAULT_MOVEMENT, motor);
      motor.dispose();
      return s.pos.z;
    };
    for (const x of [-30, 10, 18, 60]) expect(walk(x), `x ${x}`).toBeLessThan(2);
    // ma attraverso il filo si vede e si spara
    expect(physics.segmentClear({ x: 10, y: 5.6, z: -1.5 }, { x: 10, y: 5.2, z: 6 })).toBe(true);
    // finché non salta lo sbarramento, dal varco non si passa
    const open = physics.place(map, map.actors!.gate);
    expect(walk(BREACH_X + 2)).toBeLessThan(2);
    open();
    expect(walk(BREACH_X + 2)).toBeGreaterThan(12);
  });
});
