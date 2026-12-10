import { beforeAll, describe, expect, it } from 'vitest';
import { createMovementParams } from '../src/config/movement.js';
import { TEST_MAP } from '../src/maps/testMap.js';
import { horizontalSpeed, vec3 } from '../src/math.js';
import { FIXED_DT, createMoveState, emptyInput, stepMovement, type MoveInput } from '../src/movement.js';
import { PhysicsWorld, RapierMotor, initPhysics } from '../src/physics/world.js';

beforeAll(async () => {
  await initPhysics();
});

/** Yaw per guardare verso +X (avanti = -sin(yaw) = 1). */
const FACE_PLUS_X = -Math.PI / 2;

function spawn(x: number, z: number, yaw = 0) {
  const p = createMovementParams();
  const phys = new PhysicsWorld(TEST_MAP);
  const motor = new RapierMotor(phys, p);
  const s = createMoveState(vec3(x, 0.5, z));
  const input = emptyInput();
  input.yaw = yaw;
  const run = (seconds: number, inp: MoveInput = input) => {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) stepMovement(s, inp, FIXED_DT, p, motor);
  };
  run(0.5); // atterra
  return { p, s, input, run };
}

describe('collisioni con la mappa di prova', () => {
  it('cade e si appoggia al terreno', () => {
    const { s } = spawn(0, 20);
    expect(s.grounded).toBe(true);
    expect(s.pos.y).toBeGreaterThan(-0.01);
    expect(s.pos.y).toBeLessThan(0.1);
  });

  it('non attraversa il muro di cinta e perde la velocità contro di esso', () => {
    const { s, input, run } = spawn(0, 35);
    input.forward = -1; // indietro = verso +Z, il muro è a z = 40
    run(2);
    expect(s.pos.z).toBeLessThan(39.5 - 0.3);
    expect(Math.abs(s.vel.z)).toBeLessThan(0.5);
  });

  it('sale la rampa fino alla terrazza a 3 m', () => {
    const { s, input, run } = spawn(-20, 13);
    input.forward = 1; // verso -Z
    run(2);
    expect(s.pos.y).toBeGreaterThan(2.9);
    expect(s.grounded).toBe(true);
  });

  it('sale le scale fino a 3 m', () => {
    const { s, input, run } = spawn(2, -10, FACE_PLUS_X);
    input.forward = 1;
    run(1.3);
    expect(s.pos.x).toBeGreaterThan(10);
    expect(s.pos.y).toBeGreaterThan(2.9);
  });

  it('in piedi non entra nel tunnel basso, accovacciato sì', () => {
    const a = spawn(28, 10);
    a.input.forward = 1;
    a.run(2);
    expect(a.s.pos.z).toBeGreaterThan(5.5);

    const b = spawn(28, 10);
    b.input.forward = 1;
    b.input.crouch = true;
    b.run(3);
    expect(b.s.pos.z).toBeLessThan(0);
    // dentro il tunnel non ci si può rialzare
    b.input.crouch = false;
    b.input.forward = 0;
    b.run(0.3);
    expect(b.s.crouching).toBe(true);
  });

  it('una scivolata dentro il tunnel lo attraversa velocemente', () => {
    const { s, input, run } = spawn(28, 20);
    input.forward = 1;
    run(1);
    input.crouch = true;
    run(0.2);
    expect(s.sliding).toBe(true);
    expect(horizontalSpeed(s.vel)).toBeGreaterThan(8);
  });
});
