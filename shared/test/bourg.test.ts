import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildNormandy,
  claimSupply,
  createMoveState,
  createMovementParams,
  createWeaponState,
  emptyInput,
  FIXED_DT,
  getWeapon,
  grantFor,
  initPhysics,
  PhysicsWorld,
  RapierMotor,
  reachable,
  stepMovement,
  villageLoadout,
} from '../src/index.js';

const map = buildNormandy();
const cfg = createMovementParams();
let world: PhysicsWorld;
let motor: RapierMotor;
beforeAll(async () => {
  await initPhysics();
  world = new PhysicsWorld(map);
  motor = new RapierMotor(world, cfg);
});
afterAll(() => {
  motor.dispose();
  world.dispose();
});
const slots = () => villageLoadout().map((id) => createWeaponState(getWeapon(id)));
const clear = (a: Parameters<PhysicsWorld['segmentClear']>[0], b: Parameters<PhysicsWorld['segmentClear']>[1]) =>
  world.segmentClear(a, b);

describe('Borgo normanno', () => {
  it('porte percorribili dal centro del vicolo, senza salto', () => {
    const doors = map.placements!.filter((p) => p.m.startsWith('wall_door'));
    expect(doors.length).toBeGreaterThan(35);
    for (const d of doors) {
      const nx = Math.sin(d.ry),
        nz = Math.cos(d.ry);
      const x = d.x + 1.5 * nz,
        z = d.z - 1.5 * nx;
      const st = createMoveState({ x: x + 2.5 * nx, y: d.y + 0.3, z: z + 2.5 * nz });
      const cmd = { ...emptyInput(), yaw: d.ry };
      for (let t = 0; t < 53; t++) {
        cmd.forward = t < 20 ? 0 : 1;
        stepMovement(st, cmd, FIXED_DT, cfg, motor);
      }
      expect((st.pos.x - x) * nx + (st.pos.z - z) * nz, `porta ${x}, ${z}`).toBeLessThan(-0.75);
    }
  });

  it('scavalca in uscita a tutti i piani e in entrata da strada, senza passare attraverso il davanzale', () => {
    expect(world.windows.length).toBeGreaterThan(100);
    for (const w of world.windows) {
      for (const side of w.y > 9 ? [-1] : [1, -1]) {
        const st = createMoveState({ x: w.x + side * w.nx * 1.11, y: w.y + 0.21, z: w.z + side * w.nz * 1.11 });
        const cmd = { ...emptyInput(), yaw: Math.atan2(w.nx * side, w.nz * side) };
        const offset = () => side * ((st.pos.x - w.x) * w.nx + (st.pos.z - w.z) * w.nz);
        const info = `vano ${w.x},${w.y},${w.z} verso ${side}`;
        for (let i = 0; i < 20; i++) stepMovement(st, cmd, FIXED_DT, cfg, motor);
        cmd.forward = 1;
        for (let i = 0; i < 31; i++) {
          cmd.jump = i === 0;
          stepMovement(st, cmd, FIXED_DT, cfg, motor);
          if (i === 2) expect(st.vault, info).toBeDefined();
          if (Math.abs(offset()) < 0.18) expect(st.pos.y - w.y, info).toBeGreaterThan(0.739);
        }
        expect(offset(), info).toBeLessThan(-0.55);
        expect(st.vault).toBeUndefined();
      }
    }
  }, 15000);

  it('nessuna cassa sospesa, irraggiungibile o con codice inesistente', () => {
    const list = map.supplies!;
    expect(list.length).toBeGreaterThan(25);
    for (const [id, p] of list.entries()) {
      if (!['store', 'ammo', 'medkit', 'grenades'].includes(p.item)) expect(getWeapon(p.item)).toBeDefined();
      let n = 0;
      for (let i = 0; i < 16; i++) {
        const x = p.pos.x + 1.5 * Math.cos((Math.PI * i) / 8),
          z = p.pos.z + 1.5 * Math.sin((Math.PI * i) / 8);
        const hit = world.raycast({ x, y: p.pos.y + 2, z }, { x: 0, y: -1, z: 0 }, 3);
        if (
          hit &&
          Math.abs(hit.point.y - p.pos.y) < 0.38 &&
          motor.canStand(hit.point) &&
          reachable(p, hit.point, 1.62, clear)
        )
          n++;
      }
      expect(n, `cassa ${id}`).toBeGreaterThanOrEqual(5);
      // Dal basso del coperchio un raggio colpirebbe la cassa stessa. Le case
      // hanno un pavimento rialzato di 12 cm rispetto al terreno livellato.
      const rise = p.pos.y - map.terrain!.height(p.pos.x, p.pos.z);
      expect(Math.min(Math.abs(rise), Math.abs(rise - 0.12)), `base ${id}`).toBeLessThan(0.015);
    }
  });
  it('solo una raccolta per oggetto, nessuna da lontano o attraverso un muro', () => {
    const taken = new Set<number>(),
      inv = slots();
    function pick(id: number, ok = true, pos = map.spawn) {
      return claimSupply(map.supplies!, taken, id, pos, 1.62, (a, b) => ok && clear(a, b), inv, 0);
    }
    expect(pick(0, false)).toBeNull();
    expect(pick(0, true, { ...map.spawn, x: 70 })).toBeNull();
    expect(pick(-1)).toBeNull();
    expect(pick(1.2)).toBeNull();
    expect(taken.size).toBe(0);
    expect(pick(0)?.equip).toBe(map.supplies![0]!.item);
    expect(pick(0)).toBeNull();
    expect(taken.size).toBe(1);
  });
  it('mantiene la riserva entro il limite e lascia le casse a chi ne ha bisogno', () => {
    const inv = slots(),
      first = inv[0]!,
      second = inv[1]!;
    expect(grantFor('ammo', inv, 0)).toBeNull();
    expect(grantFor('store', inv, 1)).toBeNull();
    expect(grantFor(first.def.id, inv, 0)).toBeNull();
    const max = inv.map((w) => w.def.reserve);
    first.reserve -= 3;
    second.reserve -= 5;
    expect(grantFor('ammo', inv, 1)?.reserves).toEqual([first.reserve, max[1]]);
    expect(grantFor('store', inv, 0)?.reserves).toEqual(max);
    expect(first.reserve).toBe(max[0]! - 3);
  });
});
