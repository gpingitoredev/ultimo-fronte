/** Modelli delle armi (.glb) e punti chiave calcolati da tools/blender/build_weapons.py. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import metaJson from './weapons.meta.json';

export interface WeaponMeta {
  family: string;
  length: number;
  /** punti in coordinate del modello (origine = impugnatura; +Y su, -Z avanti) */
  support: [number, number, number];
  muzzle: [number, number, number];
  sight: [number, number, number];
  eject: [number, number, number];
  mag: [number, number, number] | null;
  scope: boolean;
}

export const WEAPON_META = metaJson as unknown as Record<string, WeaponMeta>;

const loader = new GLTFLoader();
const cache = new Map<string, Promise<THREE.Object3D>>();

/** Carica (una volta sola) il modello e ne restituisce una copia. */
export async function loadWeaponModel(id: string): Promise<THREE.Object3D> {
  let p = cache.get(id);
  if (!p) {
    p = loader.loadAsync(`/models/weapons/${id}.glb`).then((g) => {
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = false;
          m.receiveShadow = false;
          // metalli meno "a specchio": il cielo HDR li farebbe sembrare bianchi
          const mat = m.material as THREE.MeshStandardMaterial;
          mat.metalness = Math.min(mat.metalness, 0.45);
          mat.roughness = Math.max(mat.roughness, 0.42);
        }
      });
      return g.scene;
    });
    cache.set(id, p);
  }
  return (await p).clone(true);
}

export const v3 = (a: [number, number, number] | number[]) => new THREE.Vector3(a[0], a[1], a[2]);
