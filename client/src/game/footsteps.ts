/**
 * Passi del giocatore: un passo ogni "falcata" percorsa a terra, con il suono
 * della superficie sotto i piedi; atterraggi e strusciata della scivolata.
 */
import { PIER, waterDepth, type MapDef, type MoveState } from '@uf/shared';
import type { Sfx, StepSurface } from '../audio/sfx';

/** Che cosa c'è sotto i piedi. */
export function surfaceAt(map: MapDef, x: number, y: number, z: number): StepSurface {
  const t = map.terrain;
  if (!t) return 'concrete';
  if (waterDepth(y, t.seaLevel) > .022) return 'water';
  if (t.seaLevel !== undefined && Math.abs(y - PIER.top) < .14 &&
      Math.abs(x - PIER.x) < PIER.width / 2 + .15 && Math.abs(z - PIER.z) < PIER.length / 2 + .15) return 'wood';
  const ground = t.height(x, z);
  // sopra il terreno = su un solaio, una scala, un tetto…
  if (y > ground + 0.3) return y > ground + 2.5 ? 'wood' : 'concrete';
  if ((t.sand?.(x, z) ?? 0) > 0.5) return 'sand';
  if (t.paved(x, z) > 0.5) return 'concrete';
  return 'dirt';
}

export class Footsteps {
  onSplash?: (x: number, z: number, intensity: number) => void;
  private dist = 0;
  private wet = false;
  private wasGrounded = true;
  private fallSpeed = 0;

  update(state: MoveState, map: MapDef, sfx: Sfx, runSpeed: number): void {
    const speed = Math.hypot(state.vel.x, state.vel.z);
    const surface = surfaceAt(map, state.pos.x, state.pos.y, state.pos.z);
    const wet = surface === 'water';
    if (wet && !this.wet) {
      this.onSplash?.(state.pos.x, state.pos.z, 1);
      sfx.step('water', .63);
      this.dist = 0;
    }
    this.wet = wet;
    if (!state.grounded) this.fallSpeed = Math.max(this.fallSpeed, -state.vel.y);
    if (state.grounded && !this.wasGrounded) {
      if (this.fallSpeed > 3 && !wet) sfx.land(surface, this.fallSpeed);
      this.fallSpeed = 0;
      this.dist = 0;
    }
    this.wasGrounded = state.grounded;
    sfx.setSliding(state.sliding && state.grounded, speed, surface);

    if (!state.grounded || state.sliding || speed < 0.5) return;
    this.dist += speed / 60;
    // falcata: più lunga correndo, corta e silenziosa accovacciati
    const stride = wet ? 1.24 : state.crouching ? 0.9 : speed > runSpeed * 0.8 ? 2.2 : 1.6;
    if (this.dist >= stride) {
      this.dist -= stride;
      if (wet) this.onSplash?.(state.pos.x, state.pos.z, speed / runSpeed);
      sfx.step(surface, state.crouching ? 0.22 : 0.45 + 0.25 * Math.min(1, speed / runSpeed));
    }
  }
}
