/** Modelli delle armi (.glb) e punti chiave calcolati da tools/blender/build_weapons.py. */
import { asset } from '../asset';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { villageItems } from '@uf/shared';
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

// La scena di sviluppo dei soldati usa le stesse finiture della Normandia.
// Le altre mappe conservano il catalogo originale e la propria cache.
let periodArt = true;
export function usePeriodArt(enabled: boolean): void {
  periodArt = enabled;
}
const periodIds = new Set(villageItems);
const displayAliases: Record<string, string> = {
  // Modelli usati dai figuranti del poligono e dal visualizzatore.
  assaultrifle_2: 'assaultrifle_4',
  submachinegun_3: 'submachinegun_2',
};
export function periodPath(id: string): string | null {
  const visual = displayAliases[id] ?? id;
  return periodArt && periodIds.has(visual) ? asset(`models/period44/${visual}`) : null;
}

const loader = new GLTFLoader();
const cache = new Map<string, Promise<THREE.Object3D>>();

/** Carica (una volta sola) il modello e ne restituisce una copia. */
export async function loadWeaponModel(id: string): Promise<THREE.Object3D> {
  const path = periodPath(id) ?? asset(`models/weapons/${id}`);
  let p = cache.get(path);
  if (!p) {
    p = loader.loadAsync(`${path}.glb`).then((g) => {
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
    cache.set(path, p);
    p.catch(() => cache.delete(path));
  }
  return (await p).clone(true);
}

export const v3 = (a: [number, number, number] | number[]) => new THREE.Vector3(a[0], a[1], a[2]);
