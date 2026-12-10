/**
 * Mappa di prova della tappa 1: un cortile 80 x 80 m con rampe, scale,
 * casse, un tunnel basso e piattaforme per provare salti e scivolate.
 */
import type { BoxDef, MapDef } from './mapDef.js';

const SAND = 0xc9a978;
const STONE = 0xb8a48a;
const BRICK = 0xa8644a;
const WOOD = 0x8a6440;
const DARK = 0x6e6152;
const OLIVE = 0x6b6b45;

const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: number): BoxDef => ({
  pos: { x, y, z },
  size: { x: w, y: h, z: d },
  color,
});

/** Scatola appoggiata a terra: `y` è la base, non il centro. */
const block = (x: number, z: number, w: number, h: number, d: number, color: number, base = 0): BoxDef =>
  box(x, base + h / 2, z, w, h, d, color);

/**
 * Rampa che parte a terra in (x, zStart) e sale verso -Z
 * fino all'altezza `rise` dopo `run` metri.
 */
function ramp(x: number, zStart: number, width: number, run: number, rise: number, color: number): BoxDef {
  const t = 0.4;
  const angle = Math.atan2(rise, run);
  const length = Math.hypot(run, rise);
  const yCenter = rise / 2 - t / 2 / Math.cos(angle);
  return {
    pos: { x, y: yCenter, z: zStart - run / 2 },
    size: { x: width, y: t, z: length },
    rot: { x: angle, y: 0, z: 0 },
    color,
  };
}

/** Scala di `steps` gradini che sale verso +X. */
function stairs(x: number, z: number, width: number, steps: number, stepH: number, stepD: number, color: number): BoxDef[] {
  const out: BoxDef[] = [];
  for (let i = 0; i < steps; i++) {
    const h = stepH * (i + 1);
    out.push(block(x + i * stepD + stepD / 2, z, stepD, h, width, color));
  }
  return out;
}

function buildBoxes(): BoxDef[] {
  const b: BoxDef[] = [];
  const S = 80;
  const wallH = 5;

  // Terreno e muri di cinta
  b.push(box(0, -0.5, 0, S, 1, S, SAND));
  b.push(block(0, -S / 2, S, wallH, 1, BRICK));
  b.push(block(0, S / 2, S, wallH, 1, BRICK));
  b.push(block(-S / 2, 0, 1, wallH, S, BRICK));
  b.push(block(S / 2, 0, 1, wallH, S, BRICK));

  // Rampa (~22°) verso una terrazza alta 3 m
  b.push(ramp(-20, 10, 5, 7.5, 3, STONE));
  b.push(block(-20, -2, 10, 3, 9, STONE));
  // Seconda terrazza separata da un vuoto di 4 m
  b.push(block(-8, -2, 6, 3, 9, STONE));
  // Rampa ripida (~40°): si sale ma più lentamente
  b.push(ramp(-8, 12.5, 4, 6, 5, DARK));
  b.push(block(-8, 4.5, 4, 5, 4, DARK));

  // Scala: 12 gradini da 25 cm fino a 3 m
  b.push(...stairs(4, -10, 3, 12, 0.25, 0.5, STONE));
  b.push(block(13, -10, 6, 3, 3, STONE));

  // Casse di altezze diverse (0.5, 1, 1.5, 2 m)
  b.push(block(10, 10, 1.2, 0.5, 1.2, WOOD));
  b.push(block(13, 10, 1.2, 1, 1.2, WOOD));
  b.push(block(16, 10, 1.2, 1.5, 1.2, WOOD));
  b.push(block(19, 10, 1.2, 2, 1.2, WOOD));
  b.push(block(13, 13, 2.4, 1, 1.2, WOOD));

  // Tunnel basso (1.3 m): ci si passa solo accovacciati o in scivolata
  b.push(block(26.2, 0, 0.6, 2.5, 12, BRICK));
  b.push(block(29.8, 0, 0.6, 2.5, 12, BRICK));
  b.push(block(28, 0, 4.2, 1.2, 12, DARK, 1.3));

  // Pista lunga per scivolate, con sacchi di sabbia bassi da saltare
  for (let i = 0; i < 4; i++) b.push(block(-10 + i * 9, 30, 0.8, 0.6, 3, OLIVE));

  // Lunga discesa per provare scivolate in pendenza
  b.push(block(30, -30, 8, 4, 6, STONE));
  b.push(ramp(30, -11, 8, 16, 4, STONE));

  // Pilastri per girarci intorno
  for (let i = 0; i < 4; i++) b.push(block(-28 + (i % 2) * 6, -20 - Math.floor(i / 2) * 6, 1, 4, 1, BRICK));

  return b;
}

export const TEST_MAP: MapDef = {
  name: 'Cortile di prova',
  spawn: { x: 0, y: 0.1, z: 20 },
  spawnYaw: 0,
  boxes: buildBoxes(),
};
