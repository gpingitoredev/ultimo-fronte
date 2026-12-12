/**
 * Bersagli di prova: soldati fermi (i modelli della tappa 2) che incassano colpi,
 * cadono con l'animazione di morte e si rialzano dopo qualche secondo.
 * Usano le stesse zone del corpo (testa, busto, gambe) che useranno i giocatori.
 */
import { asset } from '../asset';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AssistTarget, BulletTarget, Vec3 } from '@uf/shared';
import { loadWeaponModel } from '../weapons/models';
import { attachWeapon } from './attachWeapon';

export interface Dummy {
  id: number;
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  pos: Vec3;
  yaw: number;
  health: number;
  deadTime: number;
}

export class Targets {
  readonly dummies: Dummy[] = [];
  readonly group = new THREE.Group();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  async spawn(points: { pos: Vec3; yaw: number }[]): Promise<void> {
    const loader = new GLTFLoader();
    const factions = ['de', 'ru', 'us'];
    const models = await Promise.all(factions.map((f) => loader.loadAsync(asset(`models/soldiers/${f}.glb`))));
    points.forEach((p, i) => {
      const gltf = models[i % models.length]!;
      const root = cloneSkinned(gltf.scene);
      root.position.set(p.pos.x, p.pos.y, p.pos.z);
      // il modello guarda verso +Z; yaw della convenzione di gioco (0 = guarda verso -Z)
      root.rotation.y = p.yaw + Math.PI;
      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          o.frustumCulled = false;
        }
      });
      this.group.add(root);
      void loadWeaponModel(['assaultrifle_2', 'submachinegun_3', 'sniperrifle_6', 'shotgun_2'][i % 4]!).then((w) => attachWeapon(root, w));
      const mixer = new THREE.AnimationMixer(root);
      const actions = new Map(gltf.animations.map((a) => [a.name, mixer.clipAction(a)]));
      actions.get('idle')?.play();
      const d = actions.get('death');
      if (d) {
        d.setLoop(THREE.LoopOnce, 1);
        d.clampWhenFinished = true;
      }
      mixer.update(Math.random() * 2);
      this.dummies.push({ id: 1000 + i, root, mixer, actions, pos: { ...p.pos }, yaw: p.yaw, health: 100, deadTime: 0 });
    });
  }

  /** Bersagli ancora in piedi, per la balistica. */
  bulletTargets(): BulletTarget[] {
    return this.dummies.filter((d) => d.health > 0).map((d) => ({ id: d.id, pose: { pos: d.pos, yaw: d.yaw, crouch: 0 } }));
  }

  /** Per la mira assistita: petto e testa di chi è in piedi. */
  assistTargets(): AssistTarget[] {
    const still = { x: 0, y: 0, z: 0 };
    return this.dummies.filter((d) => d.health > 0).map((d) => ({ id: d.id, vel: still, points: [1.25, 1.65].map((h) => ({ x: d.pos.x, y: d.pos.y + h, z: d.pos.z })) }));
  }

  /** Applica danno; ritorna true se il bersaglio è appena caduto. */
  damage(id: number, amount: number): { killed: boolean; dummy: Dummy } | null {
    const d = this.dummies.find((x) => x.id === id);
    if (!d || d.health <= 0) return null;
    d.health -= amount;
    if (d.health <= 0) {
      d.health = 0;
      d.deadTime = 4;
      const idle = d.actions.get('idle');
      const death = d.actions.get('death');
      if (death) {
        death.reset().play();
        if (idle) death.crossFadeFrom(idle, 0.1, false);
      }
      return { killed: true, dummy: d };
    }
    return { killed: false, dummy: d };
  }

  update(dt: number): void {
    for (const d of this.dummies) {
      d.mixer.update(dt);
      if (d.health <= 0) {
        d.deadTime -= dt;
        if (d.deadTime <= 0) {
          d.health = 100;
          const idle = d.actions.get('idle')!;
          const death = d.actions.get('death')!;
          idle.reset().play();
          idle.crossFadeFrom(death, 0.4, false);
        }
      }
    }
  }
}

/** Copia di un modello con scheletro (le ossa vanno ricollegate). */
export function cloneSkinned(src: THREE.Object3D): THREE.Object3D {
  const clone = src.clone(true);
  const srcBones = new Map<string, THREE.Bone>();
  const cloneBones = new Map<string, THREE.Bone>();
  src.traverse((o) => {
    if ((o as THREE.Bone).isBone) srcBones.set(o.name, o as THREE.Bone);
  });
  clone.traverse((o) => {
    if ((o as THREE.Bone).isBone) cloneBones.set(o.name, o as THREE.Bone);
  });
  clone.traverse((o) => {
    const sk = o as THREE.SkinnedMesh;
    if (!sk.isSkinnedMesh) return;
    const bones = sk.skeleton.bones.map((b) => cloneBones.get(b.name)!);
    sk.bind(new THREE.Skeleton(bones, sk.skeleton.boneInverses), sk.bindMatrix);
  });
  void srcBones;
  return clone;
}
