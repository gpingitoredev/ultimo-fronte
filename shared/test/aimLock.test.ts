import { describe, expect, it } from 'vitest';
import { leadAngles, lockTurn, pickLock, type LockInput, type LockTarget } from '../src/index.js';

const DEG = Math.PI / 180;
const base: LockInput = { eye: { x: 0, y: 1.6, z: 0 }, yaw: 0, pitch: 0, bulletSpeed: 760, gravity: 9.8, maxAngle: 35 * DEG, maxDist: 250 };
/** nemico: testa e petto, davanti a noi (yaw 0 = -z) */
const foe = (id: number, x: number, z: number, vx = 0): LockTarget => ({
  id,
  points: [{ x, y: 1.6, z }, { x, y: 1.2, z }],
  vel: { x: vx, y: 0, z: 0 },
});
const all = () => true;

describe('aggancio del bersaglio', () => {
  it('sceglie il nemico più vicino al mirino, non quello più vicino di distanza', () => {
    const l = pickLock(base, [foe(1, -8, -10), foe(2, 1, -40)], all);
    expect(l?.id).toBe(2);
  });

  it('ignora chi è dietro un muro e chi è fuori dalla zona di ricerca', () => {
    expect(pickLock(base, [foe(1, 0, -30)], () => false)).toBeNull();
    // 90° a destra: troppo lontano dal mirino
    expect(pickLock(base, [foe(1, 30, 0)], all)).toBeNull();
  });

  it('testa se si vede, altrimenti petto', () => {
    const f = foe(1, 0, -30);
    expect(pickLock(base, [f], all)?.point.y).toBe(1.6);
    expect(pickLock(base, [f], (p) => p.y < 1.5)?.point.y).toBe(1.2);
  });

  it('resta sul bersaglio agganciato anche se un altro passa più vicino al mirino', () => {
    const l = pickLock(base, [foe(1, 0.2, -30), foe(2, 3, -30)], all, 2);
    expect(l?.id).toBe(2);
  });

  it('anticipa chi corre e compensa la caduta del proiettile: il colpo arriva', () => {
    const eye = { x: 0, y: 1.6, z: 0 };
    const target = { x: 0, y: 1.6, z: -150 }, vel = { x: 6, y: 0, z: 0 };
    const a = leadAngles(eye, target, vel, 760, 9.8);
    // si simula il proiettile e il nemico, finché il proiettile arriva alla sua distanza
    const dir = { x: -Math.sin(a.yaw) * Math.cos(a.pitch), y: Math.sin(a.pitch), z: -Math.cos(a.yaw) * Math.cos(a.pitch) };
    const b = { x: eye.x, y: eye.y, z: eye.z }, v = { x: dir.x * 760, y: dir.y * 760, z: dir.z * 760 };
    let t = 0;
    const dt = 1 / 1000;
    while (b.z > target.z) {
      v.y -= 9.8 * dt;
      b.x += v.x * dt;
      b.y += v.y * dt;
      b.z += v.z * dt;
      t += dt;
    }
    const miss = Math.hypot(b.x - (target.x + vel.x * t), b.y - target.y);
    // meno di 5 cm a 150 m da un nemico che corre
    expect(miss).toBeLessThan(0.05);
  });

  it('gira la visuale in fretta, senza superare il bersaglio', () => {
    const lock = pickLock(base, [foe(1, 5, -30)], all)!;
    let yaw = 0, pitch = 0;
    for (let i = 0; i < 10; i++) {
      const t = lockTurn(lock, yaw, pitch, 30, 1 / 60);
      yaw += t.yaw;
      pitch += t.pitch;
      // mai oltre
      expect(Math.sign(lock.yaw - yaw)).toBe(Math.sign(lock.yaw));
    }
    // in un sesto di secondo è quasi arrivato
    expect(Math.abs(lock.yaw - yaw) / DEG).toBeLessThan(0.1);
  });
});
