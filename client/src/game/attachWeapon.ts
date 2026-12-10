/**
 * Mette un'arma in mano a un soldato (osso "weapon" del modello).
 *
 * L'orientamento giusto si calcola dalla posa di riposo dello scheletro, in cui l'osso
 * dell'arma punta esattamente in avanti: così non dipende da come Blender ed esportatore
 * hanno girato gli assi delle ossa.
 */
import * as THREE from 'three';

export function attachWeapon(soldier: THREE.Object3D, weapon: THREE.Object3D): void {
  let bone: THREE.Bone | null = null;
  const skinned: THREE.SkinnedMesh[] = [];
  soldier.traverse((o) => {
    if ((o as THREE.Bone).isBone && o.name === 'weapon') bone = o as THREE.Bone;
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh);
  });
  if (!bone) return;
  const b = bone as THREE.Bone;
  // salva la posa attuale, porta lo scheletro a riposo
  const saved = new Map<THREE.Object3D, THREE.Quaternion>();
  const savedPos = new Map<THREE.Object3D, THREE.Vector3>();
  for (const sk of skinned) {
    for (const bb of sk.skeleton.bones) {
      saved.set(bb, bb.quaternion.clone());
      savedPos.set(bb, bb.position.clone());
    }
    sk.skeleton.pose();
  }
  soldier.updateMatrixWorld(true);
  const boneQ = new THREE.Quaternion();
  b.getWorldQuaternion(boneQ);
  const rootQ = new THREE.Quaternion();
  soldier.getWorldQuaternion(rootQ);
  // il soldato guarda verso +Z; l'arma ha la canna verso -Z: va girata di 180°
  const want = rootQ.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
  weapon.quaternion.copy(boneQ.invert().multiply(want));
  weapon.position.set(0, 0, 0);
  // la scala del soldato non deve rimpicciolire l'arma
  const s = new THREE.Vector3();
  b.getWorldScale(s);
  weapon.scale.setScalar(1 / s.x);
  b.add(weapon);
  for (const [bb, q] of saved) bb.quaternion.copy(q);
  for (const [bb, p] of savedPos) bb.position.copy(p);
  soldier.updateMatrixWorld(true);
}
