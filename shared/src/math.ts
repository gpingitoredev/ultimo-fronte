/** Vettore 3D semplice, senza dipendenze da Three.js (la logica non conosce la grafica). */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const vec3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });

export const horizontalSpeed = (v: Vec3): number => Math.hypot(v.x, v.z);

export const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;
