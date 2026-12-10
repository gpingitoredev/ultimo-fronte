/**
 * Collisioni con Rapier. Separato dalla grafica: gira uguale nel browser e in Node.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import type { MovementParams } from '../config/movement.js';
import type { MapDef } from '../maps/mapDef.js';
import { quatFromEulerXYZ } from '../maps/mapDef.js';
import { vec3, type Vec3 } from '../math.js';
import type { CharacterMotor, MotorResult } from '../movement.js';

let ready: Promise<void> | null = null;

/** Carica il modulo WebAssembly di Rapier (una sola volta). */
export function initPhysics(): Promise<void> {
  ready ??= RAPIER.init();
  return ready;
}

/** Il mondo fisico statico di una mappa. */
export class PhysicsWorld {
  readonly world: RAPIER.World;

  constructor(map: MapDef) {
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    for (const b of map.boxes) {
      const desc = RAPIER.ColliderDesc.cuboid(b.size.x / 2, b.size.y / 2, b.size.z / 2)
        .setTranslation(b.pos.x, b.pos.y, b.pos.z)
        .setFriction(0);
      if (b.rot) desc.setRotation(quatFromEulerXYZ(b.rot));
      this.world.createCollider(desc);
    }
    // Aggiorna le strutture per le interrogazioni (raggi, forme).
    this.world.step();
  }

  dispose(): void {
    this.world.free();
  }
}

/** Distanza minima che il controller mantiene dagli ostacoli. */
const SKIN = 0.02;

/** Implementazione di CharacterMotor con il character controller di Rapier. */
export class RapierMotor implements CharacterMotor {
  private readonly collider: RAPIER.Collider;
  private readonly controller: RAPIER.KinematicCharacterController;
  private currentHeight = 0;

  constructor(
    private readonly phys: PhysicsWorld,
    /** Riferimento ai parametri "vivi": se cambiano dal pannello, li usiamo subito. */
    private readonly params: MovementParams,
  ) {
    const p = params;
    this.collider = phys.world.createCollider(
      RAPIER.ColliderDesc.capsule((p.standHeight - 2 * p.radius) / 2, p.radius),
    );
    this.currentHeight = p.standHeight;
    this.controller = phys.world.createCharacterController(SKIN);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.setSlideEnabled(true);
    this.applyParams();
  }

  /** Riapplica i parametri che il controller memorizza (gradino, pendenza). */
  applyParams(): void {
    const p = this.params;
    this.controller.enableAutostep(p.stepHeight, 0.15, false);
    this.controller.enableSnapToGround(0.3);
    this.controller.setMaxSlopeClimbAngle((p.maxSlopeDeg * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle(((p.maxSlopeDeg + 5) * Math.PI) / 180);
  }

  private setHeight(h: number): void {
    const p = this.params;
    if (h === this.currentHeight && this.collider.radius() === p.radius) return;
    this.collider.setRadius(p.radius);
    this.collider.setHalfHeight(Math.max(0.01, (h - 2 * p.radius) / 2));
    this.currentHeight = h;
  }

  move(pos: Vec3, desired: Vec3, crouching: boolean): MotorResult {
    const p = this.params;
    const h = crouching ? p.crouchHeight : p.standHeight;
    this.setHeight(h);
    this.collider.setTranslation({ x: pos.x, y: pos.y + h / 2, z: pos.z });

    this.controller.computeColliderMovement(this.collider, desired);
    const m = this.controller.computedMovement();

    let hitCeiling = false;
    const wallNormals: Vec3[] = [];
    for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
      const c = this.controller.computedCollision(i);
      if (!c) continue;
      const n = c.normal1; // normale verso l'esterno dell'ostacolo
      if (n.y < -0.7) hitCeiling = true;
      else if (Math.abs(n.y) < 0.7) wallNormals.push(vec3(n.x, n.y, n.z));
    }

    return {
      applied: vec3(m.x, m.y, m.z),
      grounded: this.controller.computedGrounded(),
      hitCeiling,
      wallNormals,
    };
  }

  canStand(pos: Vec3): boolean {
    const p = this.params;
    const shape = new RAPIER.Capsule((p.standHeight - 2 * p.radius) / 2, p.radius - 0.01);
    const center = { x: pos.x, y: pos.y + p.standHeight / 2 + 0.05, z: pos.z };
    const hit = this.phys.world.intersectionWithShape(
      center,
      { x: 0, y: 0, z: 0, w: 1 },
      shape,
      undefined,
      undefined,
      this.collider,
    );
    return hit === null;
  }

  dispose(): void {
    this.phys.world.removeCharacterController(this.controller);
    this.phys.world.removeCollider(this.collider, false);
  }
}
