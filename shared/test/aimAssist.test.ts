import { describe, expect, it } from 'vitest';
import { AimAssist, type AssistInput, type AssistTarget } from '../src/index.js';

const DEG = Math.PI / 180;
const base: AssistInput = { eye: { x: 0, y: 1.6, z: 0 }, yaw: 0, pitch: 0, mouseYaw: 0, mousePitch: 0, ads: true, firing: false, bulletSpeed: 760, gravity: 9.8 };
/** nemico 30 m davanti (yaw 0 = -z) */
const foe = (x = 0, vx = 0): AssistTarget => ({ id: 7, points: [{ x, y: 1.6, z: -30 }], vel: { x: vx, y: 0, z: 0 } });
const yes = () => true;

/** Errore medio (gradi) seguendo un nemico che corre di lato, senza toccare il mouse. */
function chase(strength: number): number {
  const a = new AimAssist();
  let yaw = 0, sum = 0;
  for (let i = 0; i < 90; i++) {
    const x = (i / 60) * 5;
    yaw += a.step({ ...base, yaw }, [foe(x, 5)], strength, 1 / 60, yes).yaw;
    sum += Math.abs(Math.atan2(-x, 30) - yaw) / DEG;
  }
  return sum / 90;
}

describe('mira assistita', () => {
  it('al massimo porta il mirino sul nemico in un attimo, a metà più piano, spenta mai', () => {
    const after = (strength: number) => {
      const a = new AimAssist();
      let yaw = 4 * DEG;
      for (let i = 0; i < 15; i++) yaw += a.step({ ...base, yaw }, [foe()], strength, 1 / 60, yes).yaw;
      return yaw / DEG;
    };
    expect(after(1)).toBeLessThan(0.3);
    expect(after(0.5)).toBeGreaterThan(after(1));
    expect(after(0)).toBeCloseTo(4);
  });

  it('segue chi corre', () => {
    expect(chase(1)).toBeLessThan(1);
    expect(chase(0)).toBeGreaterThan(5);
  });

  it('cede se il mouse se ne va, e non gira verso chi è lontano dal mirino o coperto', () => {
    const still = new AimAssist().step({ ...base, yaw: 2 * DEG }, [foe()], 1, 1 / 60, yes);
    const leaving = new AimAssist().step({ ...base, yaw: 2 * DEG, mouseYaw: 1 * DEG }, [foe()], 1, 1 / 60, yes);
    expect(Math.abs(leaving.yaw)).toBeLessThan(Math.abs(still.yaw) * 0.3);
    expect(new AimAssist().step({ ...base, yaw: 25 * DEG }, [foe()], 1, 1 / 60, yes).yaw).toBe(0);
    expect(new AimAssist().step({ ...base, yaw: 1 * DEG }, [foe()], 1, 1 / 60, () => false).yaw).toBe(0);
  });

  it('fluida anche se il nemico arriva dalla rete a scatti (30 al secondo, schermo a 144)', () => {
    const a = new AimAssist();
    const dt = 1 / 144;
    let yaw = 0, prevTurn = 0, worstJerk = 0, err = 0;
    for (let i = 0; i < 288; i++) {
      const time = i * dt;
      // la posizione si aggiorna solo quando arriva un pacchetto
      const x = Math.floor(time * 30) / 30 * 5;
      const turn = a.step({ ...base, yaw }, [foe(x, 5)], 1, dt, yes).yaw;
      yaw += turn;
      // dopo il primo mezzo secondo: quanto cambia la rotazione da un fotogramma all'altro
      if (i > 72) {
        worstJerk = Math.max(worstJerk, Math.abs(turn - prevTurn) / DEG);
        err += Math.abs(Math.atan2(-time * 5, 30) - yaw) / DEG;
      }
      prevTurn = turn;
    }
    // un nemico a 5 m/s a 30 m gira di circa 0,07° per fotogramma: gli scatti devono restare molto sotto
    expect(worstJerk).toBeLessThan(0.03);
    expect(err / (288 - 73)).toBeLessThan(1);
  });

  it('il rallentamento del mouse arriva e se ne va con dolcezza', () => {
    const a = new AimAssist();
    const slows: number[] = [];
    for (let i = 0; i < 30; i++) slows.push(a.step({ ...base, yaw: 0.2 * DEG }, [foe()], 1, 1 / 60, yes).slow);
    for (let i = 0; i < 30; i++) slows.push(a.step({ ...base, yaw: 0.2 * DEG }, [], 1, 1 / 60, yes).slow);
    for (let i = 1; i < slows.length; i++) expect(Math.abs(slows[i]! - slows[i - 1]!)).toBeLessThan(0.15);
    expect(Math.min(...slows)).toBeLessThan(0.5);
    expect(slows.at(-1)!).toBeGreaterThan(0.97);
  });

  it('raddrizza i colpi quasi a segno, non quelli sbagliati', () => {
    const a = new AimAssist();
    expect(a.step({ ...base, yaw: 1 * DEG }, [foe()], 1, 1 / 60, yes).bendYaw).toBeCloseTo(-1 * DEG, 3);
    expect(a.step({ ...base, yaw: 5 * DEG }, [foe()], 1, 1 / 60, yes).bendYaw).toBeCloseTo(0);
  });
});
