import { beforeAll, describe, expect, it } from 'vitest';
import { createMovementParams } from '../src/config/movement.js';
import { buildingRect } from '../src/maps/borgo/building.js';
import { PIER } from '../src/maps/normandia/coast.js';
import { buildNormandy } from '../src/maps/normandia/layout.js';
import { vec3 } from '../src/math.js';
import { FIXED_DT, createMoveState, emptyInput, stepMovement } from '../src/movement.js';
import { PhysicsWorld, RapierMotor, initPhysics } from '../src/physics/world.js';

const map = buildNormandy();
let phys: PhysicsWorld;

beforeAll(async () => {
  await initPhysics();
  phys = new PhysicsWorld(map);
});

/** Fa camminare un soldato da (x,z) con lo sguardo `yaw` per `seconds`. */
function walk(x: number, y: number, z: number, yaw: number, seconds: number) {
  const p = createMovementParams();
  const motor = new RapierMotor(phys, p);
  const s = createMoveState(vec3(x, y, z));
  const input = emptyInput();
  input.yaw = yaw;
  for (let i = 0; i < 20; i++) stepMovement(s, input, FIXED_DT, p, motor); // appoggio
  input.forward = 1;
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) stepMovement(s, input, FIXED_DT, p, motor);
  motor.dispose();
  return s;
}

describe('pianta della Normandia', () => {
  it('è sempre identica (stesso seme)', () => {
    const again = buildNormandy();
    expect(JSON.stringify(again.placements)).toBe(JSON.stringify(map.placements));
  });

  it('usa solo moduli che esistono nel kit', () => {
    for (const p of map.placements!) expect(map.modules![p.m], p.m).toBeDefined();
  });

  it('ha chiesa, campanile e decine di case, separate da vicoli di almeno 3 m', () => {
    const b = map.buildings;
    expect(b.filter((x) => x.kind === 'church')).toHaveLength(1);
    expect(b.filter((x) => x.kind === 'tower')).toHaveLength(1);
    expect(b.length).toBeGreaterThan(30);
    const rects = b.map(buildingRect);
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!;
        const c = rects[j]!;
        const gapX = Math.max(c.x0 - a.x1, a.x0 - c.x1);
        const gapZ = Math.max(c.z0 - a.z1, a.z0 - c.z1);
        expect(Math.max(gapX, gapZ)).toBeGreaterThanOrEqual(3 - 1e-6);
      }
    }
  });

  it('ha spiaggia, bunker, ostacoli e mezzi da sbarco', () => {
    const count = (m: string) => map.placements!.filter((p) => p.m === m).length;
    expect(count('bunker')).toBeGreaterThanOrEqual(4);
    expect(count('hedgehog')).toBeGreaterThan(30);
    expect(count('landing_craft')).toBe(3);
    expect(count('hedge')).toBeGreaterThan(40);
    expect(map.terrain!.sand!(0, 55)).toBeCloseTo(1);
    expect(map.terrain!.height(0, 70)).toBeLessThan(0); // sott'acqua
    expect(map.terrain!.height(-40, -30)).toBeGreaterThan(5); // altopiano
  });

  it('resta dentro i 150 x 150 m', () => {
    for (const r of map.buildings.map(buildingRect)) {
      expect(Math.max(Math.abs(r.x0), Math.abs(r.x1), Math.abs(r.z0), Math.abs(r.z1))).toBeLessThanOrEqual(75);
    }
  });
});

describe('collisioni della Normandia', () => {
  it('ai punti di partenza si sta in piedi sul terreno', () => {
    for (const sp of map.spawns!) {
      const s = walk(sp.pos.x, sp.pos.y + 0.5, sp.pos.z, sp.yaw, 0);
      expect(s.grounded).toBe(true);
      expect(Math.abs(s.pos.y - map.terrain!.height(sp.pos.x, sp.pos.z))).toBeLessThan(0.3);
    }
  });

  it('dalle porte si entra nelle case (quasi tutte libere)', () => {
    const doors = map.placements!.filter((p) => p.m.startsWith('wall_door'));
    let inside = 0;
    for (const d of doors) {
      const c = Math.cos(d.ry);
      const s = Math.sin(d.ry);
      // 2.5 m davanti alla porta, al centro del vano (x locale 1.5)
      const lx = 1.5;
      const lz = 2.5;
      const x = d.x + lx * c + lz * s;
      const z = d.z - lx * s + lz * c;
      const st = walk(x, d.y + 0.3, z, d.ry, 1.0);
      // coordinata z locale del soldato rispetto al muro: negativa = dentro
      const rx = st.pos.x - d.x;
      const rz = st.pos.z - d.z;
      const localZ = rx * s + rz * c;
      if (localZ < -0.8) inside++;
    }
    expect(inside / doors.length).toBeGreaterThan(0.75);
  });

  it('le scale portano al piano di sopra', () => {
    const stairs = map.placements!.filter((p) => p.m === 'stairs');
    let up = 0;
    for (const p of stairs) {
      const c = Math.cos(p.ry);
      const s = Math.sin(p.ry);
      const lx = -0.5;
      const lz = -0.75;
      const st = walk(p.x + lx * c + lz * s, p.y + 0.2, p.z - lx * s + lz * c, p.ry - Math.PI / 2, 1.4);
      if (st.pos.y > p.y + 2.8) up++;
    }
    expect(up / stairs.length).toBeGreaterThan(0.9);
  });
});

describe('battigia e pontile', () => {
  it('il tavolato si raggiunge dalla riva e si attraversa senza cadere in mare', () => {
    const z = PIER.z - PIER.length / 2 - 1.2;
    const s = walk(PIER.x, map.terrain!.height(PIER.x, z) + .1, z, Math.PI, 1.8);
    expect(s.pos.z).toBeGreaterThan(PIER.z + 4);
    expect(s.pos.y).toBeCloseTo(PIER.top, 1);
    expect(s.grounded).toBe(true);
    const floor = phys.raycast(vec3(PIER.x, 3, PIER.z), vec3(0, -1, 0), 6);
    expect(floor?.surface).toBe('wood');
    expect(floor?.point.y).toBeCloseTo(PIER.top, 3);
  });

  it('resta una via di uscita dal mare, rallentata in proporzione alla profondità', () => {
    const x = 14;
    const z = 71;
    const s = walk(x, map.terrain!.height(x, z) + .08, z, 0, 1);
    expect(s.pos.z).toBeGreaterThan(66);
    expect(s.pos.z).toBeLessThan(69);
    expect(s.grounded).toBe(true);
    const dry = walk(x, map.terrain!.height(x, z) + .08, z, 0, 3.8);
    expect(dry.pos.z).toBeLessThan(56);
    expect(dry.pos.y).toBeGreaterThan(0);
  });

  it('in acqua alta interrompe una scivolata e tiene gli occhi sopra la superficie', () => {
    const p = createMovementParams();
    const motor = new RapierMotor(phys, p);
    const s = createMoveState(vec3(14, map.terrain!.height(14, 70) + .07, 70));
    s.sliding = s.crouching = s.grounded = true;
    s.vel.x = 9;
    const cmd = { ...emptyInput(), crouch: true };
    for (let i = 0; i < 30; i++) stepMovement(s, cmd, FIXED_DT, p, motor);
    expect(s.sliding).toBe(false);
    expect(s.crouching).toBe(false);
    expect(s.pos.y + p.standEyeHeight).toBeGreaterThan(.2);
    motor.dispose();
  });

  it('spawn asciutti, a fondo mappa il fondale si può percorrere in piedi', () => {
    const t = map.terrain!;
    for (const pt of map.spawns!) expect(t.height(pt.pos.x, pt.pos.z)).toBeGreaterThan(t.seaLevel!);
    for (let x = -75; x <= 75; ++x) {
      expect(t.height(x, t.half)).toBeGreaterThan(-1.3);
      expect(t.height(x, t.half)).toBeLessThan(-.9);
    }
    expect(phys.navProbe(t.seaLevel).ground(14, 70)).toBeNull();
  });
});

describe('campanile', () => {
  it('si sale a zig-zag fino alla cella campanaria', async () => {
    const { toWorld } = await import('../src/maps/borgo/building.js');
    const tower = map.buildings.find((b) => b.kind === 'tower')!;
    const p = createMovementParams();
    const motor = new RapierMotor(phys, p);
    const start = toWorld(tower, 1.0, 0.75);
    const s = createMoveState(vec3(start.x, tower.base + 0.2, start.z));
    const input = emptyInput();
    /** cammina verso un punto (coordinate locali del campanile) */
    const goTo = (lx: number, lz: number, maxSec = 3) => {
      const t = toWorld(tower, lx, lz);
      for (let i = 0; i < maxSec / FIXED_DT; i++) {
        const dx = t.x - s.pos.x;
        const dz = t.z - s.pos.z;
        if (Math.hypot(dx, dz) < 0.25) break;
        input.yaw = Math.atan2(-dx, -dz);
        input.forward = 1;
        stepMovement(s, input, FIXED_DT, p, motor);
      }
      // fermati (come farebbe un giocatore prima di girare)
      input.forward = 0;
      for (let i = 0; i < 20; i++) stepMovement(s, input, FIXED_DT, p, motor);
    };
    for (let f = 0; f < tower.floors; f++) {
      if (f % 2 === 0) {
        goTo(1.0, 0.75); // piede della rampa lungo il muro posteriore
        goTo(5.0, 0.75); // sale verso +X
      } else {
        goTo(5.0, 2.25); // si sposta nella fascia centrale
        goTo(1.0, 2.25); // sale verso -X
      }
    }
    motor.dispose();
    expect(s.pos.y).toBeGreaterThan(tower.base + tower.floors * 3 - 0.2);
  });
});
