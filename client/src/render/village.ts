/** Kit modulare della Normandia. Ogni finitura è raggruppata e istanziata da borgo.ts. */
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CASEMENT, SHOP_NAMES } from '@uf/shared';
import { Parts } from './coast';
import { transportKit } from './transport';
import { ruralKit } from './rural';

type Piece = { geometry: T.BufferGeometry; material: T.Material };
const pi = Math.PI;
const wood = 0x613f2c,
  dark = 0x3f3028,
  iron = 0x393e3d,
  cream = 0xe5d3b4,
  white = 0xffffff;
const sides = [-1, 1];
const granite = [0xaa9984, 0xb7aa92, 0xb5a185, 0xcdbea2];
const planks = [0x865c40, 0x956947, 0x78553c, 0x927453];

function opening(mat: T.Material): Piece {
  const { sill, top, width, depth } = CASEMENT;
  const j = (3 - width) / 2;
  const blocks = [
    [0, 0, j, 3],
    [3 - j, 0, j, 3],
    [j, 0, width, sill],
    [j, top, width, 3 - top],
  ].map(([x, y, w, h]) => {
    const g = new T.BoxGeometry(w, h, depth).translate(x + w / 2, y + h / 2, 0);
    const { position: p, normal: n, uv } = g.attributes;
    for (let i = 0; i < p.count; i++)
      uv.setXY(
        i,
        (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / 3,
        1 - (Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i)) / 3,
      );
    return g;
  });
  const geometry = mergeGeometries(blocks)!;
  blocks.forEach((g) => g.dispose());
  return { geometry, material: mat };
}

/** Insegne dipinte su legno. Una texture per ciascuna iscrizione. */
function sign(
  label: string,
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
  bg: string,
  ink = '#ffedbd',
): Piece {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round((1024 * height) / width);
  const c = canvas.getContext('2d')!,
    h = canvas.height;
  c.fillStyle = bg;
  c.fillRect(0, 0, 1024, h);
  c.fillStyle = 'rgba(0,0,0,.13)';
  for (let i = 0; i < 60; i++) c.fillRect((i * 417) % 900, (i * 133) % h, 100 + (i % 11) * 26, 1);
  c.lineWidth = 3;
  c.strokeStyle = ink;
  c.strokeRect(10, 9, 1004, h - 18);
  c.font = `bold ${h * 0.67}px Georgia,serif`;
  c.fillStyle = ink;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(label, 512, h * 0.535, 934);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return {
    geometry: new T.PlaneGeometry(width, height).translate(x, y, z),
    material: new T.MeshStandardMaterial({ map, roughness: 0.85 }),
  };
}

export function villageKit(base: T.Material) {
  const kit = new Map<string, Piece[]>();
  const b = new Parts();
  function save(key: string, paint = false) {
    const layers = kit.get(key) ?? [];
    layers.push(b.finish(paint ? 'linseed' : key));
    kit.set(key, layers);
  }
  const block = b.block.bind(b),
    beam = b.line.bind(b),
    cyl = b.cylinder.bind(b);
  transportKit(b, save);
  ruralKit(b, save);
  kit.set('casement', [opening(base)]);
  for (const s of sides) {
    const x = 1.5 + s * 1.115;
    block(white, [x, 1.595, 0.209], [0.585, 1.66, 0.08]);
    for (let j = 0; j < 3; j++) block(0xd5d4ce, [x + (j - 1) * 0.178, 1.595, 0.256], [0.157, 1.548, 0.024]);
    for (const y of [0.99, 2.2]) block(white, [x, y, 0.285], [0.592, 0.094, 0.049]);
  }
  save('shutters', true);
  for (const s of sides) {
    block(dark, [1.5 + s * 0.757, 1.575, 0.16], [0.056, 1.75, 0.11]);
    for (const y of [0.99, 2.2]) block(iron, [1.5 + s * 0.906, y, 0.32], [0.225, 0.046, 0.026]);
  }
  block(0x807467, [1.5, 0.638, 0.166], [1.84, 0.12, 0.17]);
  block(cream, [1.5, 0.701, 0.065], [1.83, 0.078, 0.565]);
  block(cream, [1.5, 2.514, 0.173], [1.85, 0.143, 0.216]);
  block(0xc9ae88, [1.5, 2.53, 0.252], [0.212, 0.188, 0.107]);
  save('shutters');

  for (const s of sides) {
    for (let k = 0; k < 8; k++)
      block(b.rng.pick(granite), [1.5 + s * 0.711, 0.145 + k * 0.289, 0.164], [k % 2 ? 0.216 : 0.255, 0.281, 0.146]);
    block(cream, [1.5 + s * 0.724, 0.127, 0.135], [0.301, 0.264, 0.316]);
    block(dark, [1.5 + s * 0.604, 1.14, -0.045], [0.051, 2.3, 0.215]);
  }
  block(cream, [1.5, 2.39, 0.16], [1.784, 0.18, 0.228]);
  block(0x907c66, [1.5, 0.035, 0.194], [1.41, 0.069, 0.46]);
  block(iron, [0.43, 2.12, 0.34], [0.19, 0.362, 0.187]);
  block(0xf3cb82, [0.43, 2.112, 0.369], [0.193, 0.231, 0.189]);
  cyl(iron, [0.43, 2.338, 0.34], 0.043, 0.19, 0.15, 4);
  save('lintel');
  block(white, [1.5, 2.4, 0.285], [1.87, 0.082, 0.061]);
  save('lintel', true);
  for (const brace of [false, true]) {
    block(dark, [0.097, 1.5, 0.196], [0.168, 3, 0.12]);
    block(wood, [2.897, 1.5, 0.196], [0.169, 3, 0.12]);
    for (const y of [0.14, 2.845]) block(dark, [1.5, y, 0.198], [3, 0.175, 0.126]);
    if (brace) {
      for (const s of sides) block(wood, [1.5, 1.49, 0.192], [0.145, 3.669, 0.112], [0, 0, s * 0.784]);
      block(wood, [1.5, 1.5, 0.205], [0.146, 2.81, 0.131]);
    } else for (const s of sides) block(wood, [1.5 + s * 1.165, 2.503, 0.184], [0.144, 0.91, 0.106], [0, 0, s * -0.785]);
    save(brace ? 'brace' : 'truss');
  }
  block(0x948775, [1.5, 2.925, 0.182], [3, 0.15, 0.117]);
  block(cream, [1.5, 2.968, 0.204], [3, 0.078, 0.129]);
  save('band');
  for (let i = 0; i < 6; i++) block(wood, [0.25 + i * 0.5, -0.047, 0.346], [0.089, 0.112, 0.416], [0.31, 0, 0]);
  block(0x3e4948, [1.5, -0.153, 0.594], [3, 0.105, 0.112]);
  save('eaves44');
  block(0x455158, [1.5, 2.565, 0.523], [2.12, 0.12, 0.931], [0.237, 0, 0]);
  for (const s of sides) beam(wood, [1.5 + 0.802 * s, 1.958, 0.221], [1.5 + 0.802 * s, 2.467, 0.8], 0.066);
  save('porch');
  for (let k = 0; k < 9; k++) {
    if (k % 2) continue;
    const col = white;
    const x = 0.305 + k * 0.299;
    block(col, [x, 2.48, 0.767], [0.299, 0.054, 1.255], [0.181, 0, 0]);
    block(col, [x, 2.306, 1.37], [0.299, 0.18, 0.043]);
    cyl(col, [x, 2.243, 1.37], 0.15, 0.15, 0.045, 10, [pi / 2, 0, 0]);
  }
  save('awning', true);
  // Le strisce chiare mantengono il proprio colore con ogni variante della tenda.
  for (let k = 1; k < 9; k += 2) {
    const x = 0.305 + k * 0.299;
    block(cream, [x, 2.48, 0.767], [0.298, 0.062, 1.254], [0.181, 0, 0]);
    block(cream, [x, 2.307, 1.375], [0.298, 0.179, 0.046]);
    cyl(cream, [x, 2.243, 1.38], 0.149, 0.149, 0.046, 10, [pi / 2, 0, 0]);
  }
  save('awning');
  block(wood, [1.5, -0.06, 0.8], [3, 0.13, 1.64]);
  block(iron, [1.5, 0.847, 1.56], [2.99, 0.062, 0.083]);
  for (let i = 0; i < 14; i++) block(iron, [0.07 + i * 0.22, 0.43, 1.56], [0.033, 0.86, 0.035]);
  for (const x of [0.09, 2.91]) {
    block(iron, [x, 0.847, 0.861], [0.07, 0.062, 1.45]);
    beam(iron, [x, -0.165, 0.184], [x, -0.121, 1.313], 0.045);
  }
  save('parapet');
  for (const [z, r, color] of [
    [0.013, 1.154, iron],
    [0.082, 1.042, 0xb19057],
    [0.13, 0.955, cream],
  ])
    cyl(color, [0, 0, z], r, r, 0.1, 24, [pi / 2, 0, 0]);
  for (let i = 0; i < 12; i++) {
    const a = (pi * i) / 6;
    block(iron, [0.8 * Math.sin(a), 0.8 * Math.cos(a), 0.199], [0.056, i % 3 ? 0.139 : 0.24, 0.048], [0, 0, -a]);
  }
  beam(iron, [0, 0, 0.225], [0.616, 0.375, 0.225], 0.042);
  beam(iron, [0, 0, 0.225], [-0.275, 0.378, 0.225], 0.058);
  save('clock44');
  block(wood, [0, 0, 0], [0.177, 2.05, 0.14]);
  block(wood, [0, 0.426, 0], [1.226, 0.184, 0.146]);
  save('cross44');
  SHOP_NAMES.forEach((s, i) => {
    const key = 'shop' + i;
    block(dark, [0, 0, 0], [4.32, 0.499, 0.129]);
    save(key);
    kit
      .get(key)!
      .push(
        sign(
          s,
          4.231,
          0.42,
          0,
          0,
          0.067,
          ['#344353', '#71332b', '#7b3924', '#265655', '#42563f', '#3a4960', '#80492b', '#4a634f'][i]!,
        ),
      );
  });
  block(wood, [0, 1.19, 0], [0.16, 2.54, 0.16]);
  for (let k = 0; k < 2; k++) block(dark, [k === 0 ? 0.241 : -0.241, 2.293 - k * 0.391, 0.118], [1.654, 0.348, 0.093]);
  save('waypost');
  kit
    .get('waypost')!
    .push(
      sign('ÉGLISE  →', 1.62, 0.31, 0.241, 2.293, 0.17, '#e0d4b8', '#312e2a'),
      sign('←  PORT', 1.62, 0.31, -0.241, 1.902, 0.17, '#244c52'),
    );

  // Fontana, vasca e panchine.
  cyl(0x807a6a, [0, 0.078, 0], 1.74, 1.81, 0.184, 12);
  cyl(0x867c6c, [0, 0.346, 0], 1.543, 1.59, 0.465, 12);
  cyl(0x476f71, [0, 0.595, 0], 1.52, 1.52, 0.04, 12);
  for (let k = 0; k < 12; k++) {
    const a = ((k + 0.5) * pi) / 6;
    block(b.rng.pick(granite), [1.475 * Math.sin(a), 0.604, 1.475 * Math.cos(a)], [0.795, 0.131, 0.224], [0, a, 0]);
  }
  for (const [y, top, bot, h] of [
    [0.735, 0.56, 0.667, 0.215],
    [1.33, 0.283, 0.432, 1.115],
    [1.89, 0.499, 0.421, 0.152],
    [2.06, 0.291, 0.449, 0.25],
  ])
    cyl(0xb9ae97, [0, y, 0], top, bot, h, 8);
  b.add(new T.DodecahedronGeometry(0.258), 0xa99d85, [0, 2.346, 0]);
  for (const s of sides) {
    beam(0x49534b, [0, 1.58, 0], [0, 1.511, s * 0.573], 0.08);
    beam(0x94bfc0, [0, 1.517, s * 0.57], [0, 0.63, s * 0.702], 0.024);
  }
  save('fountain');
  for (const s of sides) {
    block(iron, [s * 0.76, 0.215, 0], [0.077, 0.472, 0.435]);
    block(iron, [s * 0.76, 0.625, -0.211], [0.077, 0.784, 0.074], [-0.16, 0, 0]);
  }
  for (let i = 0; i < 3; i++) block(planks[i]!, [0, 0.491, (i - 1) * 0.173], [2, 0.065, 0.158]);
  for (let i = 0; i < 2; i++) block(planks[i]!, [0, 0.738 + i * 0.182, -0.236 - i * 0.037], [2, 0.159, 0.05], [-0.16, 0, 0]);
  save('bench44');
  for (const x of [-0.69, 0.69]) for (const z of [-0.31, 0.31]) block(wood, [x, 0.409, z], [0.092, 0.839, 0.095]);
  for (let i = 0; i < 5; i++) block(planks[i % 4]!, [0, 0.838, (i - 2) * 0.173], [1.671, 0.08, 0.169]);
  for (const x of [-0.43, -0.12]) cyl(0x64533d, [x, 1.018, 0], 0.088, 0.116, 0.274, 8);
  block(0xd9c38b, [0.39, 0.9, 0.025], [0.354, 0.047, 0.246], [0, 0.198, 0]);
  save('worktable');
  for (const x of [-1.25, 1.25]) for (const z of [-0.558, 0.558]) block(wood, [x, 1.135, z], [0.09, 2.276, 0.098]);
  for (let k = 0; k < 4; k++) block(planks[k]!, [0, 0.155 + k * 0.224, 0], [2.741, 0.205, 1.285]);
  for (let k = 0; k < 4; k++) {
    const x = -1.008 + k * 0.67;
    block(wood, [x, 0.95, 0], [0.656, 0.14, 1.17]);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 2; j++)
        b.add(new T.IcosahedronGeometry(0.134), [0x985444, 0xcc9552, 0x889553, 0xbe6c40][k]!, [
          x + (j - 0.5) * 0.25,
          1.064,
          (i - 1.5) * 0.259,
        ]);
  }
  for (const s of sides)
    for (let k = 0; k < 9; k++)
      if (k % 2) block(cream, [(k - 4) * 0.35, 2.38, 0.499 * s], [0.35, 0.067, 1.101], [s * 0.41, 0, 0]);
  save('stall');
  for (const s of sides)
    for (let k = 0; k < 9; k++)
      if (k % 2 === 0) block(white, [(k - 4) * 0.35, 2.38, 0.499 * s], [0.35, 0.067, 1.101], [s * 0.41, 0, 0]);
  save('stall', true);
  return kit;
}
