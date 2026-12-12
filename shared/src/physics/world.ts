/**
 * Collisioni con Rapier. Separato dalla grafica: gira uguale nel browser e in Node.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import type { MovementParams } from '../config/movement.js';
import type { MapDef } from '../maps/mapDef.js';
import { quatFromEulerXYZ } from '../maps/mapDef.js';
import { vec3, type Vec3 } from '../math.js';
import type { CharacterMotor, MotorResult } from '../movement.js';
import { vaultPoint, type Vault } from '../movement.js';
import { CASEMENT } from '../maps/normandia/town.js';
import type { NavProbe } from '../br/navgrid.js';

let ready: Promise<void> | null = null;

/** Carica il modulo WebAssembly di Rapier (una sola volta). */
export function initPhysics(): Promise<void> {
  ready ??= RAPIER.init();
  return ready;
}

/** Tipo di superficie di un modulo (per particelle e suoni degli impatti). */
export function surfaceOf(module: string, category?: string): string {
  if (category === 'filo') return 'wire';
  if (category === 'legno') return 'wood';
  if (category==='veicoli' || category==='ferro' || /truck|barrel/.test(module)) return 'metal';
  if (/sandbag/.test(module)) return 'sand';
  if (/crate|cart|beam|stairs|railing|floor|cypress|olive/.test(module)) return 'wood';
  if (/roof|chimney/.test(module)) return 'tile';
  if (category === 'macerie') return 'stone';
  return 'stone';
}

export interface RayHit {
  point: Vec3;
  normal: Vec3;
  surface: string;
  t: number;
}

/** Il mondo fisico statico di una mappa. */
export class PhysicsWorld {
  readonly world: RAPIER.World;
  /** superficie di ogni collider (per handle) */
  private readonly surfaces = new Map<number, string>();
  /** collider dei personaggi: i proiettili li ignorano (usano le hitbox) */
  readonly characterColliders = new Set<number>();

  readonly seaLevel?: number;
  readonly windows: { x:number; y:number; z:number; nx:number; nz:number }[]=[];

  constructor(map: MapDef) {
    this.seaLevel = map.terrain?.seaLevel;
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    if (map.terrain) this.addTerrain(map);
    if (map.placements && map.modules) this.addPlacements(map);
    for (const b of map.boxes) {
      const desc = RAPIER.ColliderDesc.cuboid(b.size.x / 2, b.size.y / 2, b.size.z / 2)
        .setTranslation(b.pos.x, b.pos.y, b.pos.z)
        .setFriction(0);
      if (b.rot) desc.setRotation(quatFromEulerXYZ(b.rot));
      const col = this.world.createCollider(desc);
      this.surfaces.set(col.handle, b.invisible ? 'none' : 'stone');
    }
    // Aggiorna le strutture per le interrogazioni (raggi, forme).
    this.world.step();
  }

  /** Terreno come maglia di triangoli (1 m di passo) sull'area di gioco. */
  private addTerrain(map: MapDef): void {
    const t = map.terrain!;
    const b0 = t.bounds ?? { x0: -t.half, x1: t.half, z0: -t.half, z1: t.half };
    const x0 = b0.x0 - 2, z0 = b0.z0 - 2;
    const n = Math.round(b0.x1 + 2 - x0) + 1;
    const rows = Math.round(b0.z1 + 2 - z0) + 1;
    const verts = new Float32Array(n * rows * 3);
    for (let iz = 0; iz < rows; iz++) {
      for (let ix = 0; ix < n; ix++) {
        const x = x0 + ix;
        const z = z0 + iz;
        const k = (iz * n + ix) * 3;
        verts[k] = x;
        verts[k + 1] = t.height(x, z);
        verts[k + 2] = z;
      }
    }
    const idx = new Uint32Array((n - 1) * (rows - 1) * 6);
    let k = 0;
    for (let iz = 0; iz < rows - 1; iz++) {
      for (let ix = 0; ix < n - 1; ix++) {
        const a = iz * n + ix;
        const b = a + 1;
        const c = a + n;
        const d = c + 1;
        idx.set([a, c, b, b, c, d], k);
        k += 6;
      }
    }
    const col = this.world.createCollider(RAPIER.ColliderDesc.trimesh(verts, idx).setFriction(0));
    this.surfaces.set(col.handle, 'dirt');
  }

  /** Collisioni dei moduli piazzati (muri, tetti, oggetti…). */
  private addPlacements(map: MapDef): void {
    this.build(map, map.placements!);
  }

  /** Aggiunge dei pezzi; ritorna la funzione che li toglie (sbarramenti che saltano in aria). */
  place(map: MapDef, list: NonNullable<MapDef['placements']>): () => void {
    const made = this.build(map, list);
    // i raggi vedono le modifiche solo dopo un passo del motore
    this.world.step();
    return () => {
      for (const c of made.splice(0)) {
        this.surfaces.delete(c.handle);
        this.world.removeCollider(c, false);
      }
      this.world.step();
    };
  }

  private build(map: MapDef, list: NonNullable<MapDef['placements']>): RAPIER.Collider[] {
    const made: RAPIER.Collider[] = [];
    for (const p of list) {
      const info = map.modules![p.m];
      if (!info) continue;
      const surface = surfaceOf(p.m, info.category);
      const cy = Math.cos(p.ry);
      const sy = Math.sin(p.ry);
      if(p.m==='casement') this.windows.push({x:p.x+1.5*cy,y:p.y,z:p.z-1.5*sy,nx:sy,nz:cy});
      // rotazione attorno a Y come quaternione
      const qy = { x: 0, y: Math.sin(p.ry / 2), z: 0, w: Math.cos(p.ry / 2) };
      for (const c of info.colliders) {
        const [lx, ly, lz] = c.c as [number, number, number];
        const [qx, qyy, qz, qw] = c.q as [number, number, number, number];
        // q = qy * qLocale
        const q = {
          w: qy.w * qw - qy.y * qyy,
          x: qy.w * qx + qy.y * qz,
          y: qy.w * qyy + qy.y * qw,
          z: qy.w * qz - qy.y * qx,
        };
        const desc = RAPIER.ColliderDesc.cuboid(c.s[0]! / 2, c.s[1]! / 2, c.s[2]! / 2)
          .setTranslation(p.x + lx * cy + lz * sy, p.y + ly, p.z - lx * sy + lz * cy)
          .setRotation(q)
          .setFriction(0);
        const col = this.world.createCollider(desc);
        made.push(col);
        this.surfaces.set(col.handle, surface);
      }
    }
    return made;
  }

  /**
   * Primo impatto lungo il raggio o + d*t (d normalizzato), entro maxT. Ignora i personaggi e i confini.
   * Il filo spinato ferma chi cammina ma non colpi e sguardi: conta solo con `wire`.
   */
  raycast(o: Vec3, d: Vec3, maxT: number, wire = false): RayHit | null {
    const ray = new RAPIER.Ray(o, d);
    const hit = this.world.castRayAndGetNormal(ray, maxT, true, undefined, undefined, undefined, undefined, (c) => {
      if (this.characterColliders.has(c.handle)) return false;
      const s = this.surfaces.get(c.handle);
      return s !== 'none' && (wire || s !== 'wire');
    });
    if (!hit) return null;
    const t = hit.timeOfImpact;
    return {
      t,
      point: { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t },
      normal: { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z },
      surface: this.surfaces.get(hit.collider.handle) ?? 'stone',
    };
  }

  /**
   * Corpo di un altro soldato (visto in rete): una capsula che si sposta dove dice il server,
   * così non lo si attraversa. I proiettili la ignorano (usano le zone del corpo).
   */
  addProxyCapsule(height = 1.8, radius = 0.35): { set(p: Vec3, crouch: boolean): void; remove(): void } {
    const col = this.world.createCollider(RAPIER.ColliderDesc.capsule((height - 2 * radius) / 2, radius));
    this.characterColliders.add(col.handle);
    return {
      set: (p, crouch) => {
        const h = crouch ? height * 0.6 : height;
        col.setHalfHeight(Math.max(0.01, (h - 2 * radius) / 2));
        col.setTranslation({ x: p.x, y: p.y + h / 2, z: p.z });
      },
      remove: () => {
        this.characterColliders.delete(col.handle);
        this.world.removeCollider(col, false);
      },
    };
  }

  /** true se il segmento a→b non tocca niente (personaggi esclusi). */
  segmentClear(a: Vec3, b: Vec3, wire = false): boolean {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return true;
    return this.raycast(a, { x: dx / len, y: dy / len, z: dz / len }, len, wire) === null;
  }

  /**
   * Interrogazioni per la griglia di navigazione dei bot:
   * suolo piatto, spazio per stare in piedi, niente mare; passaggi liberi all'altezza
   * delle ginocchia e del petto.
   */
  navProbe(seaLevel?: number): NavProbe {
    const standShape = new RAPIER.Capsule(0.6, 0.3);
    const ident = { x: 0, y: 0, z: 0, w: 1 };
    const solid = (c: RAPIER.Collider) => !this.characterColliders.has(c.handle);
    return {
      ground: (x, z) => {
        const hit = this.raycast({ x, y: 80, z }, { x: 0, y: -1, z: 0 }, 160);
        if (!hit || hit.normal.y < 0.78) return null;
        const y = hit.point.y;
        if (seaLevel !== undefined && y < seaLevel - 0.35) return null;
        // capsula di un soldato in piedi, sollevata dell'altezza di un gradino
        const center = { x, y: y + 0.3 + 0.9, z };
        const blocked = this.world.intersectionWithShape(center, ident, standShape, undefined, undefined, undefined, undefined, solid);
        return blocked ? null : y;
      },
      clear: (ax, ay, az, bx, by, bz) =>
        this.segmentClear({ x: ax, y: ay + 0.55, z: az }, { x: bx, y: by + 0.55, z: bz }, true) &&
        this.segmentClear({ x: ax, y: ay + 1.3, z: az }, { x: bx, y: by + 1.3, z: bz }, true),
    };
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

  get seaLevel(): number | undefined {
    return this.phys.seaLevel;
  }

  constructor(
    private readonly phys: PhysicsWorld,
    /** Riferimento ai parametri "vivi": se cambiano dal pannello, li usiamo subito. */
    private readonly params: MovementParams,
  ) {
    const p = params;
    this.collider = phys.world.createCollider(
      RAPIER.ColliderDesc.capsule((p.standHeight - 2 * p.radius) / 2, p.radius),
    );
    phys.characterColliders.add(this.collider.handle);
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

  vault(pos: Vec3, wish: Vec3): Vault | undefined {
    const p=this.params;
    for (const w of this.phys.windows) {
      if(Math.abs(w.y-pos.y)>.37 || Math.abs(pos.x-w.x)>1.85 || Math.abs(pos.z-w.z)>1.85) continue;
      const n=(pos.x-w.x)*w.nx+(pos.z-w.z)*w.nz;
      const side=Math.sign(n);
      const lateral=(pos.x-w.x)*w.nz-(pos.z-w.z)*w.nx;
      if(Math.abs(n)<.38 || Math.abs(n)>1.6 || Math.abs(lateral)>.62 ||
          side*(wish.x*w.nx+wish.z*w.nz)>-.62) continue;
      const offset=Math.max(-.18,Math.min(.18,lateral));
      const sill=w.y+CASEMENT.sill+.085;
      const to=vec3(w.x-.93*w.nx*side+offset*w.nz,sill,w.z-.93*w.nz*side-offset*w.nx);
      const v:Vault={from:{...pos},to,sill,time:0};
      const shape=new RAPIER.Capsule((p.crouchHeight-2*p.radius)/2,p.radius-.005);
      for (let i=1;i<=12;i++) {
        const c=vaultPoint(v,.455*i/12);
        c.y+=p.crouchHeight/2;
        if(this.phys.world.intersectionWithShape(c,{x:0,y:0,z:0,w:1},shape,undefined,undefined,this.collider)) return;
      }
      return v;
    }
    return;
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
    this.phys.characterColliders.delete(this.collider.handle);
    this.phys.world.removeCharacterController(this.controller);
    this.phys.world.removeCollider(this.collider, false);
  }
}
