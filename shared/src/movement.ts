/**
 * Logica del movimento del giocatore.
 *
 * È "pura": non sa nulla di Three.js né di come sono fatte le collisioni.
 * Riceve lo stato, i comandi e un `CharacterMotor` (chi risolve le collisioni)
 * e aggiorna lo stato. Così la stessa funzione girerà nel client (prediction)
 * e nel server (autoritativo), e si può testare senza browser.
 *
 * Va chiamata a passo fisso (FIXED_DT), mai con il dt variabile del rendering.
 */
import type { MovementParams } from './config/movement.js';
import { horizontalSpeed, vec3, type Vec3 } from './math.js';

/** Passo fisso della simulazione: 60 aggiornamenti al secondo. */
export const FIXED_DT = 1 / 60;

/** Comandi del giocatore per un singolo passo. */
export interface MoveInput {
  /** -1 indietro … +1 avanti */
  forward: number;
  /** -1 sinistra … +1 destra */
  right: number;
  /** Rotazione orizzontale in radianti (0 = guardo verso -Z). */
  yaw: number;
  jump: boolean;
  crouch: boolean;
  aim: boolean;
  /** moltiplicatore della velocità (es. armi pesanti); 1 se assente */
  speedMul?: number;
}

export const emptyInput = (): MoveInput => ({
  forward: 0,
  right: 0,
  yaw: 0,
  jump: false,
  crouch: false,
  aim: false,
});

/** Stato del movimento di un soldato. `pos` è la posizione dei piedi. */
export interface MoveState {
  vault?: Vault;
  releaseAfterVault?: boolean;
  pos: Vec3;
  vel: Vec3;
  grounded: boolean;
  crouching: boolean;
  sliding: boolean;
  /** Tempo rimasto alla scivolata in corso. */
  slideTime: number;
  /** Tempo prima che una nuova scivolata dia di nuovo la spinta. */
  slideCooldown: number;
  /** Tempo rimasto per il "coyote jump". */
  coyote: number;
  /** Tempo rimasto per un salto premuto in anticipo. */
  jumpBuffer: number;
  prevJump: boolean;
  prevCrouch: boolean;
}

export const createMoveState = (pos: Vec3 = vec3()): MoveState => ({
  pos: { ...pos },
  vel: vec3(),
  grounded: false,
  crouching: false,
  sliding: false,
  slideTime: 0,
  slideCooldown: 0,
  coyote: 0,
  jumpBuffer: 0,
  prevJump: false,
  prevCrouch: false,
});

/** Risultato di uno spostamento con collisioni. */
export interface MotorResult {
  /** Spostamento effettivamente applicato (dopo le collisioni). */
  applied: Vec3;
  grounded: boolean;
  hitCeiling: boolean;
  /** Normali (verso l'esterno dell'ostacolo) dei muri toccati. */
  wallNormals: Vec3[];
}

/** Chi risolve le collisioni: Rapier nel gioco, un pavimento finto nei test. */
export interface Vault {
  from: Vec3;
  to: Vec3;
  sill: number;
  time: number;
}

export interface CharacterMotor {
  vault?(pos: Vec3, wish: Vec3): Vault | undefined;
  readonly seaLevel?: number;
  move(pos: Vec3, desired: Vec3, crouching: boolean): MotorResult;
  /** C'è spazio per alzarsi in piedi in questa posizione? */
  canStand(pos: Vec3): boolean;
}

/** Direzione desiderata (orizzontale, lunghezza 0 o 1) a partire dai comandi. */
export function wishDirection(input: MoveInput): Vec3 {
  const sin = Math.sin(input.yaw);
  const cos = Math.cos(input.yaw);
  // avanti = (-sin, 0, -cos), destra = (cos, 0, -sin)
  let x = -sin * input.forward + cos * input.right;
  let z = -cos * input.forward - sin * input.right;
  const len = Math.hypot(x, z);
  if (len < 1e-6) return vec3();
  x /= len;
  z /= len;
  return vec3(x, 0, z);
}

/** Accelerazione "alla Quake": aggiunge velocità solo lungo `dir` fino a `wishSpeed`. */
export function accelerate(vel: Vec3, dir: Vec3, wishSpeed: number, accel: number, dt: number): void {
  const current = vel.x * dir.x + vel.z * dir.z;
  const add = wishSpeed - current;
  if (add <= 0) return;
  const amount = Math.min(accel * dt, add);
  vel.x += dir.x * amount;
  vel.z += dir.z * amount;
}

/** Attrito orizzontale. `stopSpeed` rende la frenata decisa alle basse velocità. */
export function applyFriction(vel: Vec3, friction: number, stopSpeed: number, dt: number): void {
  const speed = horizontalSpeed(vel);
  if (speed < 1e-4) {
    vel.x = 0;
    vel.z = 0;
    return;
  }
  const control = Math.max(speed, stopSpeed);
  const newSpeed = Math.max(0, speed - control * friction * dt);
  const k = newSpeed / speed;
  vel.x *= k;
  vel.z *= k;
}

function tryStartSlide(s: MoveState, p: MovementParams): void {
  if (s.sliding) return;
  const speed = horizontalSpeed(s.vel);
  if (speed < p.slideMinSpeed) return;
  s.sliding = true;
  s.crouching = true;
  s.slideTime = p.slideDuration;
  if (s.slideCooldown <= 0) {
    const k = (speed + p.slideBoost) / speed;
    s.vel.x *= k;
    s.vel.z *= k;
    s.slideCooldown = p.slideBoostCooldown;
  }
}

function jump(s: MoveState, p: MovementParams): void {
  // Niente attrito in questo passo: la velocità orizzontale si conserva (slide-hop / bunny hop).
  s.vel.y = p.jumpSpeed;
  s.grounded = false;
  s.sliding = false;
  s.jumpBuffer = 0;
  s.coyote = 0;
}

/** Profondità reale ai piedi, anche sopra gli oggetti. Le creste delle onde sono solo visive. */
export function waterDepth(y: number, seaLevel?: number): number {
  return seaLevel === undefined ? 0 : Math.max(0, seaLevel - y);
}

const SLIDE_DEPTH = 0.16;

/** Scavalcamento in due tempi: raccolta delle gambe, poi attraversamento del vano. */
export function vaultPoint(v: Vault, t: number): Vec3 {
  const ease=(a:number)=> {const u=Math.max(0,Math.min(1,a));return u*u*(3-2*u);};
  const k=ease((t-.155)/.30);
  return vec3(v.from.x+(v.to.x-v.from.x)*k,v.from.y+(v.sill-v.from.y)*ease(t/.155),v.from.z+(v.to.z-v.from.z)*k);
}

function stepVault(s:MoveState, v:Vault, dt:number, motor:CharacterMotor) {
  const time=v.time+dt;
  const p=vaultPoint(v,time);
  const desired=vec3(p.x-s.pos.x,p.y-s.pos.y,p.z-s.pos.z);
  s.crouching=true;
  s.releaseAfterVault=s.prevJump;
  s.sliding=s.grounded=false;
  s.coyote=s.jumpBuffer=0;
  s.vel=vec3();
  const r=motor.move(s.pos,desired,true);
  s.pos.x+=r.applied.x;
  s.pos.y+=r.applied.y;
  s.pos.z+=r.applied.z;
  // Le collisioni restano attive, anche se qualcuno occupa il vano durante il passaggio.
  const blocked=Math.hypot(s.pos.x-p.x,s.pos.y-p.y,s.pos.z-p.z)>.10;
  s.vault = blocked || time>=.455 ? undefined : {...v,time};
}

/** Fa avanzare il movimento di un passo `dt`. Modifica `s`. */
export function stepMovement(
  s: MoveState,
  input: MoveInput,
  dt: number,
  p: MovementParams,
  motor: CharacterMotor,
): void {
  const jumpPressed = input.jump && !s.prevJump;
  const crouchPressed = input.crouch && !s.prevCrouch;
  s.prevJump = input.jump;
  s.prevCrouch = input.crouch;

  s.slideCooldown = Math.max(0, s.slideCooldown - dt);
  s.jumpBuffer = jumpPressed ? p.jumpBufferTime : Math.max(0, s.jumpBuffer - dt);
  if (!input.jump) s.releaseAfterVault = false;
  const wantsJump = !s.releaseAfterVault && (s.jumpBuffer > 0 || (p.autoHop && input.jump));
  const wish = wishDirection(input);
  if (!s.vault && s.grounded && wantsJump && input.forward > 0 && !s.sliding)
    s.vault = motor.vault?.(s.pos,wish);
  if (s.vault) return stepVault(s,s.vault,dt,motor);

  // --- Accovacciarsi / rialzarsi ---
  const depth = waterDepth(s.pos.y, motor.seaLevel);
  const wet = Math.min(1, depth / 1.08);
  const drag = wet * wet * (3 - 2 * wet);
  const canSlide = depth < SLIDE_DEPTH;
  if (!canSlide) {
    s.slideTime = 0;
    s.sliding = false;
  }
  if (input.crouch && depth < p.crouchEyeHeight - .27) {
    s.crouching = true;
  } else if (s.crouching && motor.canStand(s.pos)) {
    s.crouching = false;
    s.sliding = false;
  }
  if (canSlide && s.grounded && crouchPressed) tryStartSlide(s, p);

  // --- Velocità orizzontale ---
  if (s.grounded) {
    if (wantsJump) {
      jump(s, p);
    } else if (s.sliding) {
      const before = horizontalSpeed(s.vel);
      applyFriction(s.vel, p.slideFriction, 0, dt);
      const after = horizontalSpeed(s.vel);
      // Sterzata: si curva ma non si guadagna velocità.
      accelerate(s.vel, wish, after, p.slideSteer, dt);
      const steered = horizontalSpeed(s.vel);
      if (steered > after && steered > 0) {
        s.vel.x *= after / steered;
        s.vel.z *= after / steered;
      }
      s.slideTime -= dt;
      if (s.slideTime <= 0 || before < p.slideEndSpeed) s.sliding = false;
    } else {
      applyFriction(s.vel, p.groundFriction, p.stopSpeed, dt);
      const base = s.crouching ? p.crouchSpeed : p.runSpeed;
      const wishSpeed = base * (1 - .63 * drag) * (input.aim ? p.aimSpeedMul : 1) * (input.speedMul ?? 1);
      accelerate(s.vel, wish, wishSpeed, p.groundAccel, dt);
    }
  } else {
    if (wantsJump && s.coyote > 0) jump(s, p);
    accelerate(s.vel, wish, p.airWishSpeed, p.airAccel, dt);
  }

  // La resistenza frena anche lo slancio di chi salta dalla sabbia.
  if (drag > 0) {
    const resistance = Math.exp(-4.4 * drag * dt);
    s.vel.x *= resistance;
    s.vel.z *= resistance;
    if (s.vel.y > 0) s.vel.y *= Math.exp(-6 * drag * dt);
  }

  // Limite di velocità orizzontale
  const hs = horizontalSpeed(s.vel);
  if (hs > p.maxHorizontalSpeed) {
    const k = p.maxHorizontalSpeed / hs;
    s.vel.x *= k;
    s.vel.z *= k;
  }

  // --- Gravità ---
  s.vel.y -= p.gravity * dt;

  // --- Spostamento con collisioni ---
  const desired = vec3(s.vel.x * dt, s.vel.y * dt, s.vel.z * dt);
  const res = motor.move(s.pos, desired, s.crouching);
  s.pos.x += res.applied.x;
  s.pos.y += res.applied.y;
  s.pos.z += res.applied.z;

  const wasGrounded = s.grounded;
  s.grounded = res.grounded && s.vel.y <= 0;

  if (s.grounded) {
    s.vel.y = 0;
    s.coyote = p.coyoteTime;
  } else {
    s.coyote = Math.max(0, s.coyote - dt);
    s.sliding = false;
  }
  if (res.hitCeiling && s.vel.y > 0) s.vel.y = 0;

  // Contro un muro si perde solo la componente di velocità che va dentro il muro.
  // Se il muro è stato superato (es. lo scalino di una scala salito in automatico),
  // lo spostamento verso il muro è avvenuto davvero e la velocità non si tocca.
  for (const n of res.wallNormals) {
    const len = Math.hypot(n.x, n.z);
    if (len < 1e-4) continue;
    const nx = n.x / len;
    const nz = n.z / len;
    const wanted = desired.x * nx + desired.z * nz;
    const done = res.applied.x * nx + res.applied.z * nz;
    if (wanted < 0 && done < wanted * 0.5) continue;
    const d = s.vel.x * nx + s.vel.z * nz;
    if (d < 0) {
      s.vel.x -= nx * d;
      s.vel.z -= nz * d;
    }
  }

  // Atterraggio con accovacciamento premuto: nuova scivolata (catena di slide-hop).
  if (!wasGrounded && s.grounded && input.crouch && waterDepth(s.pos.y, motor.seaLevel) < SLIDE_DEPTH) {
    tryStartSlide(s, p);
  }
}

/** Altezza degli occhi desiderata (il client la ammorbidisce per la telecamera). */
export const eyeHeight = (s: MoveState, p: MovementParams): number =>
  s.crouching ? p.crouchEyeHeight : p.standEyeHeight;
