/** Modelli delle armi (.glb) e punti chiave calcolati da tools/blender/build_weapons.py. */
import { asset } from '../asset';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ATELIER44, villageItems } from '@uf/shared';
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

const baseMeta = metaJson as unknown as Record<string, WeaponMeta>;
export const WEAPON_META: Record<string, WeaponMeta> = { ...baseMeta };
const atelierIds = new Set<string>();
for (const { id, base } of ATELIER44) {
  WEAPON_META[id] = baseMeta[base]!;
  atelierIds.add(id);
}

// La scena di sviluppo dei soldati usa le stesse finiture della Normandia.
// Le altre mappe conservano il catalogo originale e la propria cache.
let periodArt = true;
export function usePeriodArt(enabled: boolean): void {
  periodArt = enabled;
}
const periodIds = new Set(villageItems);
const displayAliases: Record<string, string> = {
  // Modelli usati dai figuranti del poligono e dal visualizzatore.
  assaultrifle_2: 'uf_vire',
  submachinegun_3: 'uf_ecume',
};
export function periodPath(id: string): string | null {
  const visual = periodArt ? displayAliases[id] ?? id : id;
  if (atelierIds.has(visual)) return asset(`models/atelier44/${visual}`);
  return periodArt && periodIds.has(visual) ? asset(`models/period44/${visual}`) : null;
}

/** Livrea: cambia i colori (per vertice) di un'arma appena caricata. La usa Quattroventi. */
let livery: ((id: string, geometry: THREE.BufferGeometry) => void) | null = null;
export function setLivery(fn: typeof livery): void {
  livery = fn;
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
          livery?.(id, m.geometry);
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

/** Spazio libero tra il punto mirato e la cima dell'arma, come tangente dell'angolo (circa 10 pixel). */
const CLEARANCE = 0.0135;

/**
 * Punti chiave adattati alla forma VERA del modello caricato.
 *
 * Alcune armi hanno un modello diverso da quello misurato in Blender (le finiture del 1944):
 * con i punti vecchi, mirando, l'arma finiva davanti al puntino. Qui si cerca l'altezza
 * dell'occhio dalla quale nessuna parte dell'arma copre il centro dello schermo.
 * @param eye distanza tra occhio e impugnatura mirando
 */
export function fitMeta(id: string, model: THREE.Object3D, eye: number): WeaponMeta {
  const meta = WEAPON_META[displayAliases[id] && periodPath(id) ? displayAliases[id] : id]!;
  if (meta.scope) return meta; // nel cannocchiale l'arma sparisce
  let sight = -Infinity;
  let front = Infinity;
  const v = new THREE.Vector3();
  const each = (fn: () => void) => {
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const pos = mesh.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        fn();
      }
    });
  };
  each(() => {
    front = Math.min(front, v.z);
    // vale anche per il calcio, che passa accanto all'occhio
    sight = Math.max(sight, v.y + Math.max(0, eye - v.z) * CLEARANCE);
  });
  // la volata: il centro della punta della canna
  let lo = Infinity, hi = -Infinity;
  each(() => {
    if (v.z < front + 0.012) {
      lo = Math.min(lo, v.y);
      hi = Math.max(hi, v.y);
    }
  });
  return { ...meta, sight: [meta.sight[0], sight, meta.sight[2]], muzzle: periodPath(id) ? [meta.muzzle[0], (lo + hi) / 2, front] : meta.muzzle };
}

export const v3 = (a: [number, number, number] | number[]) => new THREE.Vector3(a[0], a[1], a[2]);
