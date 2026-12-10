import { describe, expect, it } from 'vitest';
import { createMovementParams } from '../src/config/movement.js';
import { horizontalSpeed, vec3, type Vec3 } from '../src/math.js';
import {
  FIXED_DT,
  createMoveState,
  emptyInput,
  stepMovement,
  type CharacterMotor,
  type MoveInput,
  type MoveState,
} from '../src/movement.js';

/** Pavimento infinito a y = 0, senza muri: isola la logica dalle collisioni. */
class FlatMotor implements CharacterMotor {
  standRoom = true;
  move(pos: Vec3, d: Vec3) {
    let dy = d.y;
    let grounded = false;
    if (pos.y + dy <= 0) {
      dy = -pos.y;
      grounded = true;
    }
    return { applied: vec3(d.x, dy, d.z), grounded, hitCeiling: false, wallNormals: [] };
  }
  canStand() {
    return this.standRoom;
  }
}

const p = createMovementParams();

function setup() {
  const s = createMoveState(vec3(0, 0, 0));
  const motor = new FlatMotor();
  const input = emptyInput();
  // un passo per "appoggiarsi" a terra
  stepMovement(s, input, FIXED_DT, p, motor);
  return { s, motor, input };
}

function run(s: MoveState, input: MoveInput, motor: CharacterMotor, seconds: number, params = p) {
  const n = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < n; i++) stepMovement(s, input, FIXED_DT, params, motor);
}

describe('movimento a terra', () => {
  it('raggiunge la velocità di corsa in poco tempo senza superarla', () => {
    const { s, motor, input } = setup();
    input.forward = 1;
    run(s, input, motor, 0.25);
    expect(horizontalSpeed(s.vel)).toBeCloseTo(p.runSpeed, 1);
    run(s, input, motor, 2);
    expect(horizontalSpeed(s.vel)).toBeLessThanOrEqual(p.runSpeed + 1e-6);
  });

  it('va nella direzione guardata (yaw 0 = verso -Z)', () => {
    const { s, motor, input } = setup();
    input.forward = 1;
    run(s, input, motor, 1);
    expect(s.pos.z).toBeLessThan(-5);
    expect(Math.abs(s.pos.x)).toBeLessThan(1e-6);
  });

  it('in diagonale non è più veloce', () => {
    const { s, motor, input } = setup();
    input.forward = 1;
    input.right = 1;
    run(s, input, motor, 1);
    expect(horizontalSpeed(s.vel)).toBeLessThanOrEqual(p.runSpeed + 1e-6);
  });

  it('si ferma rapidamente lasciando i tasti', () => {
    const { s, motor, input } = setup();
    input.forward = 1;
    run(s, input, motor, 1);
    input.forward = 0;
    run(s, input, motor, 0.4);
    expect(horizontalSpeed(s.vel)).toBeLessThan(0.05);
  });

  it('mirando si va più piano', () => {
    const { s, motor, input } = setup();
    input.forward = 1;
    input.aim = true;
    run(s, input, motor, 1);
    expect(horizontalSpeed(s.vel)).toBeCloseTo(p.runSpeed * p.aimSpeedMul, 1);
  });

  it('accovacciati si va più piano', () => {
    const { s, motor, input } = setup();
    input.forward = 1;
    input.crouch = true; // da fermo: niente scivolata
    run(s, input, motor, 1);
    expect(s.sliding).toBe(false);
    expect(horizontalSpeed(s.vel)).toBeCloseTo(p.crouchSpeed, 1);
  });
});

describe('salto', () => {
  it('raggiunge l’altezza prevista e ricade a terra', () => {
    const { s, motor, input } = setup();
    input.jump = true;
    stepMovement(s, input, FIXED_DT, p, motor);
    input.jump = false;
    let maxY = 0;
    for (let i = 0; i < 120; i++) {
      stepMovement(s, input, FIXED_DT, p, motor);
      maxY = Math.max(maxY, s.pos.y);
    }
    const expected = (p.jumpSpeed * p.jumpSpeed) / (2 * p.gravity);
    expect(maxY).toBeGreaterThan(expected * 0.9);
    expect(maxY).toBeLessThan(expected * 1.05);
    expect(s.grounded).toBe(true);
  });

  it('un salto premuto poco prima di atterrare viene eseguito (buffer)', () => {
    const { s, motor, input } = setup();
    s.pos.y = 0.05;
    s.grounded = false;
    s.vel.y = -2;
    input.jump = true;
    stepMovement(s, input, FIXED_DT, p, motor); // atterra
    input.jump = false;
    stepMovement(s, input, FIXED_DT, p, motor); // salta grazie al buffer
    expect(s.vel.y).toBeGreaterThan(0);
  });

  it('coyote jump: si può saltare appena usciti da un bordo', () => {
    const { s, motor, input } = setup();
    s.grounded = false;
    s.coyote = p.coyoteTime;
    s.pos.y = 0.5;
    input.jump = true;
    stepMovement(s, input, FIXED_DT, p, motor);
    expect(s.vel.y).toBeGreaterThan(p.jumpSpeed * 0.9);
  });

  it('bunny hop tenendo premuto salto conserva la velocità', () => {
    const { s, motor, input } = setup();
    input.forward = 1;
    run(s, input, motor, 1);
    input.jump = true;
    run(s, input, motor, 3);
    expect(horizontalSpeed(s.vel)).toBeGreaterThan(p.runSpeed * 0.98);
  });

  it('in aria girando con lo strafe si guadagna velocità', () => {
    const { s, motor, input } = setup();
    input.forward = 1;
    run(s, input, motor, 1);
    const start = horizontalSpeed(s.vel);
    input.forward = 0;
    input.right = 1;
    input.jump = true;
    stepMovement(s, input, FIXED_DT, p, motor);
    input.jump = false;
    // gira la visuale verso destra (yaw decresce) mentre tiene "destra"
    for (let i = 0; i < 30; i++) {
      input.yaw -= 0.035;
      stepMovement(s, input, FIXED_DT, p, motor);
    }
    expect(horizontalSpeed(s.vel)).toBeGreaterThan(start + 0.5);
  });
});

describe('scivolata e slide-hop', () => {
  function runAndSlide() {
    const env = setup();
    env.input.forward = 1;
    run(env.s, env.input, env.motor, 1);
    env.input.crouch = true;
    stepMovement(env.s, env.input, FIXED_DT, p, env.motor);
    return env;
  }

  it('correndo e accovacciandosi si scivola con una spinta', () => {
    const { s } = runAndSlide();
    expect(s.sliding).toBe(true);
    expect(horizontalSpeed(s.vel)).toBeGreaterThan(p.runSpeed + p.slideBoost * 0.9);
  });

  it('la scivolata finisce e si rallenta', () => {
    const { s, motor, input } = runAndSlide();
    run(s, input, motor, p.slideDuration + 0.5);
    expect(s.sliding).toBe(false);
    expect(horizontalSpeed(s.vel)).toBeLessThanOrEqual(p.crouchSpeed + 0.1);
  });

  it('da fermi non si scivola', () => {
    const { s, motor, input } = setup();
    input.crouch = true;
    stepMovement(s, input, FIXED_DT, p, motor);
    expect(s.sliding).toBe(false);
    expect(s.crouching).toBe(true);
  });

  it('la spinta ha un tempo di recupero', () => {
    const { s, motor, input } = runAndSlide();
    input.crouch = false;
    stepMovement(s, input, FIXED_DT, p, motor);
    const before = horizontalSpeed(s.vel);
    input.crouch = true;
    stepMovement(s, input, FIXED_DT, p, motor);
    expect(s.sliding).toBe(true);
    expect(horizontalSpeed(s.vel)).toBeLessThanOrEqual(before);
  });

  it('slide-hop: saltando dalla scivolata si conserva la velocità', () => {
    const { s, motor, input } = runAndSlide();
    run(s, input, motor, 0.1);
    const before = horizontalSpeed(s.vel);
    input.jump = true;
    stepMovement(s, input, FIXED_DT, p, motor);
    expect(s.grounded).toBe(false);
    expect(s.sliding).toBe(false);
    expect(horizontalSpeed(s.vel)).toBeGreaterThanOrEqual(before - 0.05);
  });

  it('atterrando con accovacciamento premuto si riparte in scivolata', () => {
    const { s, motor, input } = runAndSlide();
    input.jump = true;
    stepMovement(s, input, FIXED_DT, p, motor);
    input.jump = false;
    // resta accovacciato fino all'atterraggio
    for (let i = 0; i < 120 && !s.grounded; i++) stepMovement(s, input, FIXED_DT, p, motor);
    expect(s.grounded).toBe(true);
    expect(s.sliding).toBe(true);
  });

  it('non ci si alza se manca spazio sopra la testa', () => {
    const { s, motor, input } = setup();
    input.crouch = true;
    stepMovement(s, input, FIXED_DT, p, motor);
    motor.standRoom = false;
    input.crouch = false;
    run(s, input, motor, 0.5);
    expect(s.crouching).toBe(true);
    motor.standRoom = true;
    stepMovement(s, input, FIXED_DT, p, motor);
    expect(s.crouching).toBe(false);
  });
});

describe('limiti', () => {
  it('la velocità orizzontale non supera il massimo', () => {
    const { s, motor, input } = setup();
    s.vel.x = 100;
    stepMovement(s, input, FIXED_DT, p, motor);
    expect(horizontalSpeed(s.vel)).toBeLessThanOrEqual(p.maxHorizontalSpeed);
  });
});
