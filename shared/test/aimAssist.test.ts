import { describe, expect, it } from 'vitest';
import { aimAssist } from '../src/index.js';

const eye = { x: 0, y: 1.6, z: 0 };
/** nemico 30 m davanti (yaw 0 = -z) */
const foe = { point: { x: 0, y: 1.6, z: -30 }, radius: 0.35 };
const yes = () => true;

describe('mira assistita', () => {
  it('porta piano verso il nemico vicino al mirino, senza superarlo', () => {
    let yaw = 0.02, pitch = -0.01;
    const first = aimAssist(eye, yaw, pitch, [foe], 0.5, 1, 1 / 60, yes);
    // in un fotogramma si muove pochissimo: non è un aggancio
    expect(Math.abs(first.yaw)).toBeLessThan(0.002);
    for (let i = 0; i < 180; i++) {
      const r = aimAssist(eye, yaw, pitch, [foe], 0.5, 1, 1 / 60, yes);
      yaw += r.yaw;
      pitch += r.pitch;
      expect(yaw).toBeGreaterThanOrEqual(0);
    }
    expect(yaw).toBeLessThan(0.002);
    expect(Math.abs(pitch)).toBeLessThan(0.002);
  });

  it('non fa nulla se il nemico è lontano dal mirino, coperto, o se è spenta', () => {
    const none = { yaw: 0, pitch: 0, slow: 1 };
    expect(aimAssist(eye, 0.3, 0, [foe], 1, 1, 1 / 60, yes)).toEqual(none);
    expect(aimAssist(eye, 0.01, 0, [foe], 1, 1, 1 / 60, () => false)).toEqual(none);
    expect(aimAssist(eye, 0.01, 0, [foe], 0, 1, 1 / 60, yes)).toEqual(none);
  });

  it('senza mirare rallenta soltanto il mouse', () => {
    const r = aimAssist(eye, 0.005, 0, [foe], 0.5, 0, 1 / 60, yes);
    expect(r.yaw).toBeCloseTo(0);
    expect(r.slow).toBeLessThan(0.9);
    expect(r.slow).toBeGreaterThan(0.5);
  });
});
