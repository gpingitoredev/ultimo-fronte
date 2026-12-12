/**
 * Effetti nel mondo: traccianti, fori di proiettile, sbuffi e scintille degli impatti,
 * bossoli espulsi, lampo di luce alla volata.
 * Tutto a "pool" (oggetti riusati): nessuna allocazione mentre si spara.
 */
import * as THREE from 'three';

const SURFACE_COLOR: Record<string, number> = {
  stone: 0xcfc3ad,
  dirt: 0x8a7458,
  wood: 0x8a6440,
  metal: 0xffc070,
  sand: 0xc7b48a,
  tile: 0xb86a4a,
  flesh: 0x5a1610,
  acqua: 0xa9b8b3,
};

function canvasTexture(draw: (g: CanvasRenderingContext2D, s: number) => void, size = 64): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const holeTex = () =>
  canvasTexture((g, s) => {
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, 'rgba(10,8,6,1)');
    grad.addColorStop(0.25, 'rgba(20,16,12,0.95)');
    grad.addColorStop(0.45, 'rgba(60,50,40,0.5)');
    grad.addColorStop(1, 'rgba(60,50,40,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
  });

const puffTex = () =>
  canvasTexture((g, s) => {
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
  });

interface Tracer {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  life: number;
  bright: boolean;
}

interface Puff {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  max: number;
  size: number;
  color: THREE.Color;
}

interface Shell {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  life: number;
  bounced: boolean;
  ground: number;
}

export class Effects {
  readonly group = new THREE.Group();
  private readonly tracers: Tracer[] = [];
  private readonly decals: THREE.InstancedMesh;
  private decalIndex = 0;
  private readonly puffs: Puff[] = [];
  private readonly puffMesh: THREE.InstancedMesh;
  private readonly shells: Shell[] = [];
  private readonly shellMesh: THREE.InstancedMesh;
  readonly muzzleLight = new THREE.PointLight(0xffb060, 0, 9, 2);
  private lightTime = 0;
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpS = new THREE.Vector3();
  private readonly tmpC = new THREE.Color();

  /** chiamato quando un bossolo tocca terra (per il suono) */
  onShellLand: ((pos: THREE.Vector3) => void) | null = null;

  constructor(
    scene: THREE.Scene,
    private readonly groundAt: (x: number, z: number) => number,
  ) {
    scene.add(this.group);
    this.group.add(this.muzzleLight);

    // traccianti: barre luminose allungate
    const tracerGeo = new THREE.BoxGeometry(0.02, 0.02, 1);
    tracerGeo.translate(0, 0, -0.5);
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    for (let i = 0; i < 48; i++) {
      const mesh = new THREE.Mesh(tracerGeo, tracerMat.clone());
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.tracers.push({ mesh, from: new THREE.Vector3(), to: new THREE.Vector3(), life: 0, bright: false });
    }

    // fori di proiettile
    const decalGeo = new THREE.PlaneGeometry(1, 1);
    this.decals = new THREE.InstancedMesh(
      decalGeo,
      new THREE.MeshStandardMaterial({ map: holeTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 1 }),
      300,
    );
    this.decals.count = 0;
    this.decals.frustumCulled = false;
    this.group.add(this.decals);

    // sbuffi di polvere e scintille
    this.puffMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: puffTex(), transparent: true, depthWrite: false, vertexColors: false }),
      400,
    );
    this.puffMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(400 * 3), 3);
    this.puffMesh.count = 0;
    this.puffMesh.frustumCulled = false;
    this.group.add(this.puffMesh);

    // bossoli
    const shellGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.028, 6);
    shellGeo.rotateZ(Math.PI / 2);
    this.shellMesh = new THREE.InstancedMesh(shellGeo, new THREE.MeshStandardMaterial({ color: 0xc9a046, metalness: 0.9, roughness: 0.3 }), 60);
    this.shellMesh.count = 0;
    this.shellMesh.frustumCulled = false;
    this.group.add(this.shellMesh);
  }

  /** Lampo di luce alla volata (illumina muri e terreno vicini). */
  flashLight(at: THREE.Vector3, strength: number): void {
    this.muzzleLight.position.copy(at);
    this.muzzleLight.intensity = 6 * strength;
    this.lightTime = 0.05;
  }

  /** Tracciante dal punto `from` che segue il proiettile. */
  tracer(from: THREE.Vector3, to: THREE.Vector3, bright: boolean): number {
    const t = this.tracers.find((x) => x.life <= 0) ?? this.tracers[0]!;
    t.from.copy(from);
    t.to.copy(to);
    t.life = 1;
    t.bright = bright;
    t.mesh.visible = true;
    return this.tracers.indexOf(t);
  }

  /** Aggiorna la testa del tracciante (posizione attuale del proiettile). */
  moveTracer(i: number, head: THREE.Vector3, alive: boolean): void {
    const t = this.tracers[i];
    if (!t) return;
    t.to.copy(head);
    if (!alive) t.life = Math.min(t.life, 0.05);
  }

  impact(point: THREE.Vector3, normal: THREE.Vector3, surface: string): void {
    // foro (non sul terreno sterrato o la sabbia, dove non si vedrebbe)
    if (surface !== 'dirt' && surface !== 'sand' && surface !== 'flesh' && surface !== 'acqua') {
      const n = normal.clone().normalize();
      this.tmpQ.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      const rot = new THREE.Quaternion().setFromAxisAngle(n, Math.random() * Math.PI * 2);
      this.tmpQ.premultiply(rot);
      const s = 0.07 + Math.random() * 0.04;
      this.tmpS.set(s, s, s);
      this.tmpM.compose(point.clone().addScaledVector(n, 0.004), this.tmpQ, this.tmpS);
      this.decals.setMatrixAt(this.decalIndex, this.tmpM);
      this.decalIndex = (this.decalIndex + 1) % 300;
      this.decals.count = Math.max(this.decals.count, this.decalIndex === 0 ? 300 : this.decalIndex);
      this.decals.instanceMatrix.needsUpdate = true;
    }
    // sbuffi
    const color = SURFACE_COLOR[surface] ?? 0xbbbbbb;
    const count = surface === 'metal' ? 10 : 6;
    for (let i = 0; i < count; i++) {
      const spark = surface === 'metal' && i < 7;
      const v = normal
        .clone()
        .multiplyScalar(spark ? 4 + Math.random() * 4 : 0.6 + Math.random() * 1.2)
        .add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(spark ? 4 : 1.2));
      this.puffs.push({
        pos: point.clone().addScaledVector(normal, 0.05),
        vel: v,
        life: 0,
        max: spark ? 0.18 : 0.6 + Math.random() * 0.6,
        size: spark ? 0.03 : 0.12 + Math.random() * 0.15,
        color: new THREE.Color(spark ? 0xffd080 : color),
      });
    }
    if (this.puffs.length > 400) this.puffs.splice(0, this.puffs.length - 400);
  }

  /** Scoppio: terra (o acqua) e fumo scagliati in alto. */
  blast(at: THREE.Vector3, size: number, color: number): void {
    this.flashLight(at.clone().setY(at.y + 1), 3 * size);
    const n = Math.round(90 * size);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, out = Math.random(), smoke = i % 3 === 0;
      this.puffs.push({
        pos: at.clone().add(new THREE.Vector3(Math.cos(a) * out, Math.random() * 1.5, Math.sin(a) * out).multiplyScalar(size)),
        vel: new THREE.Vector3(Math.cos(a) * out * 5, smoke ? 1.5 + Math.random() * 2 : 4 + Math.random() * 9, Math.sin(a) * out * 5).multiplyScalar(0.5 + size * 0.5),
        life: 0,
        max: smoke ? 2 + Math.random() * 2 : 0.7 + Math.random() * 1.1,
        size: (smoke ? 0.9 + Math.random() : 0.1 + Math.random() * 0.4) * size,
        color: new THREE.Color(color).multiplyScalar(smoke ? 0.8 : 0.5 + Math.random() * 0.6),
      });
    }
    if (this.puffs.length > 400) this.puffs.splice(0, this.puffs.length - 400);
  }

  shell(at: THREE.Vector3, vel: THREE.Vector3): void {
    if (this.shells.length >= 60) this.shells.shift();
    this.shells.push({
      pos: at.clone(),
      vel: vel.clone(),
      rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
      spin: new THREE.Vector3(Math.random() * 30, Math.random() * 30, Math.random() * 10),
      life: 4,
      bounced: false,
      ground: this.groundAt(at.x, at.z),
    });
  }

  update(dt: number, camera: THREE.Camera): void {
    // luce della volata
    this.lightTime -= dt;
    if (this.lightTime <= 0) this.muzzleLight.intensity = 0;

    // traccianti: segmento tra coda e testa, la coda insegue la testa
    for (const t of this.tracers) {
      if (t.life <= 0) {
        t.mesh.visible = false;
        continue;
      }
      t.life -= dt * 3;
      const dir = t.to.clone().sub(t.from);
      const dist = dir.length();
      const len = Math.min(dist, t.bright ? 7 : 4);
      if (len < 0.01) continue;
      const tail = t.to.clone().addScaledVector(dir.normalize(), -len);
      t.from.lerp(t.to, Math.min(1, dt * 6));
      t.mesh.position.copy(tail);
      t.mesh.lookAt(t.to);
      t.mesh.rotateY(Math.PI); // il box si estende verso -Z
      const w = t.bright ? 1.4 : 0.8;
      t.mesh.scale.set(w, w, len);
      (t.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, Math.min(1, t.life)) * (t.bright ? 1 : 0.5);
    }

    // sbuffi rivolti alla telecamera
    const camQ = camera.quaternion;
    let n = 0;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]!;
      p.life += dt;
      if (p.life >= p.max) {
        this.puffs.splice(i, 1);
        continue;
      }
      p.vel.y -= (p.size < 0.05 ? 9 : 0.6) * dt;
      p.vel.multiplyScalar(1 - dt * (p.size < 0.05 ? 0.5 : 2.5));
      p.pos.addScaledVector(p.vel, dt);
      const k = p.life / p.max;
      const s = p.size * (1 + k * 2.5);
      this.tmpS.set(s, s, s);
      this.tmpM.compose(p.pos, camQ, this.tmpS);
      this.puffMesh.setMatrixAt(n, this.tmpM);
      this.tmpC.copy(p.color).multiplyScalar(1 - k * 0.9);
      this.puffMesh.setColorAt(n, this.tmpC);
      n++;
    }
    this.puffMesh.count = n;
    this.puffMesh.instanceMatrix.needsUpdate = true;
    if (this.puffMesh.instanceColor) this.puffMesh.instanceColor.needsUpdate = true;

    // bossoli con un rimbalzo
    let m = 0;
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i]!;
      s.life -= dt;
      if (s.life <= 0) {
        this.shells.splice(i, 1);
        continue;
      }
      if (s.vel.lengthSq() > 0) {
        s.vel.y -= 9.8 * dt;
        s.pos.addScaledVector(s.vel, dt);
        s.rot.x += s.spin.x * dt;
        s.rot.y += s.spin.y * dt;
        if (s.pos.y < s.ground + 0.006) {
          s.pos.y = s.ground + 0.006;
          if (!s.bounced) {
            s.bounced = true;
            s.vel.set(s.vel.x * 0.35, Math.abs(s.vel.y) * 0.3, s.vel.z * 0.35);
            s.spin.multiplyScalar(0.4);
            this.onShellLand?.(s.pos);
          } else {
            s.vel.set(0, 0, 0);
            s.rot.x = Math.PI / 2;
          }
        }
      }
      this.tmpQ.setFromEuler(s.rot);
      this.tmpS.set(1, 1, 1);
      this.tmpM.compose(s.pos, this.tmpQ, this.tmpS);
      this.shellMesh.setMatrixAt(m++, this.tmpM);
    }
    this.shellMesh.count = m;
    this.shellMesh.instanceMatrix.needsUpdate = true;
  }
}
