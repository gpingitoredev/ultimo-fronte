/** Frutteti, margini del paese e arredo della strada. Moduli a colori di vertice. */
import * as T from 'three';
import { Parts } from './coast';
const pi = Math.PI;
const wood = 0x6a4832,
  iron = 0x383936;
const foliage = [0x3c5636, 0x516438, 0x647844, 0x809253, 0x536e45];
const stone = [0x887f70, 0xb4a58c, 0x908675, 0x685f55];
export function ruralKit(b: Parts, save: (name: string, paint?: boolean) => void) {
  const block = b.block.bind(b),
    beam = b.line.bind(b),
    cyl = b.cylinder.bind(b);
  const r = b.rng,
    side = [-1, 1];
  for (let i = 0; i < 3; i++) {
    for (const s of side) {
      block(i === 1 ? 0x675037 : 0x826749, [0, 0.059 + i * 0.113, s * 0.279], [1.15, 0.109, 0.054]);
      block(0x795b3f, [s * 0.545, 0.059 + i * 0.113, 0], [0.052, 0.109, 0.512]);
    }
  }
  block(0x362b21, [0, 0.019, 0], [1.124, 0.043, 0.571]);
  for (const s of side) for (const d of side) block(iron, [s * 0.516, 0.17, d * 0.307], [0.103, 0.364, 0.038]);
  save('chest44');
  for (const s of side) {
    b.add(new T.TorusGeometry(0.552, 0.054, 5, 14), wood, [0, 0.55, s * 0.74]);
    cyl(iron, [0, 0.553, s * 0.747], 0.107, 0.11, 0.173, 8, [pi / 2, 0, 0]);
    for (let i = 0; i < 5; i++) block(wood, [0, 0.552, s * 0.744], [1.062, 0.037, 0.057], [0, 0, (i * pi) / 5]);
    for (let i = 0; i < 3; i++)
      block(i === 0 ? 0x815b39 : 0x9a7349, [0, 0.67 + i * 0.153, 0.598 * s], [1.962, 0.134, 0.084]);
    beam(wood, [0.66, 0.594, s * 0.46], [2.5, 0.139, s * 0.506], 0.058);
  }
  block(wood, [0, 0.558, 0], [1.939, 0.136, 1.173]);
  save('cart44');
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 1.047;
    block(0xb9ae9d, [x, 0.025, 0], [1.034, 0.149, 1.071]);
    block(i % 2 ? 0x8c8275 : 0x9e9485, [x, 0.068, 0.542], [1.038, 0.184, 0.198]);
  }
  save('curb');
  block(iron, [0, 0.028, 0], [0.71, 0.05, 0.402]);
  for (let i = 0; i < 8; i++) block(0x65645f, [(i - 3.5) * 0.084, 0.055, 0], [0.032, 0.016, 0.41]);
  save('drain');
  cyl(iron, [0, 1.799, 0], 0.047, 0.119, 3.8, 9);
  for (const [y, rad, h] of [
    [0.22, 0.194, 0.48],
    [0.55, 0.14, 0.21],
    [3.484, 0.149, 0.143],
    [3.481, 0.227, 0.058],
    [4.198, 0.099, 0.149],
  ])
    cyl(iron, [0, y, 0], rad, rad * 1.14, h, 8);
  cyl(0xffdf9a, [0, 3.8, 0], 0.318, 0.211, 0.56, 4, [0, pi / 4, 0]);
  cyl(iron, [0, 4.173, 0], 0.081, 0.418, 0.213, 4, [0, pi / 4, 0]);
  for (const s of side)
    for (const d of side) beam(iron, [0.154 * s, 3.537, 0.154 * d], [0.233 * s, 4.082, 0.233 * d], 0.021);
  save('lamp44');
  cyl(wood, [0, 2.88, 0], 0.093, 0.165, 5.84, 8);
  block(wood, [0, 5.376, 0], [1.458, 0.141, 0.15]);
  for (const s of side) cyl(0xe4d6be, [0.532 * s, 5.5, 0], 0.064, 0.078, 0.164, 7);
  save('telegraph');
  for (const s of side)
    for (let i = 0; i < 8; i++) {
      const h = (j: number) => 5.578 - 1.752 * Math.sin((pi * j) / 8) * 0.39;
      beam(0x343632, [s * 0.532, h(i), -i * 1.75], [s * 0.532, h(i + 1), -(i + 1) * 1.75], 0.018, 4);
    }
  save('cable');
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 5; j++)
      block(
        r.pick(stone),
        [(j - 2) * 0.595, 0.117 + i * 0.291, r.range(-0.034, 0.034)],
        [0.579, 0.279, 0.52],
        [0, r.range(-0.038, 0.038), 0],
      );
  for (let i = 0; i < 6; i++) block(r.pick(stone), [(i - 2.5) * 0.496, 0.896, 0], [0.48, 0.105, 0.589]);
  save('stonebank');
  for (let i = 0; i < 3; i++) {
    const x = i === 2 ? 0 : (i - 0.5) * 1.081;
    const y = i === 2 ? 1.283 : 0.4;
    for (let j = 0; j < 3; j++)
      block([0xad8642, 0xcda558, 0xbd964e][j]!, [x, y + (j - 1) * 0.285, 0], [1.031, 0.295, 1.747], [0, 0.032 * j, 0]);
    for (const s of side) block(wood, [x, y, 0.491 * s], [1.056, 0.89, 0.036]);
  }
  save('haycart');
  for (const tall of [true, false]) {
    const scale = tall ? 1.3 : 0.87;
    const height = scale * 2.589;
    const rock = (x: number, y: number, z: number, size: number, color: number) =>
      b.rock([x * scale, y * scale, z * scale], [size * scale, 0.85 * size * scale, scale * size * 0.86], color);
    cyl(wood, [0, height * 0.451, 0], scale * 0.107, scale * 0.219, height * 1.13, 7);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.399,
        x = Math.cos(a),
        z = Math.sin(a),
        y = 2.27 + (i % 4) * 0.36;
      beam(wood, [0, scale * (1.17 + 0.142 * i), 0], [x * scale * 1.206, y * scale, z * scale * 1.206], scale * 0.091, 5);
      rock(x * 1.19, y + 0.312, z * 1.19, 1.166, foliage[i % 3]!);
      rock(x * 1.336, y + 0.818, z * 1.306, 0.875, r.pick(foliage.slice(2)));
    }
    rock(0.16, 3.967, 0.07, 1.364, foliage[2]!);
    rock(-0.38, 4.714, 0.053, 0.936, foliage[3]!);
    save(tall ? 'elm' : 'apple_tree');
  }
  for (const edge of [true, false]) {
    const x = edge ? 0 : 2;
    block(edge ? 0x6e6653 : 0x756348, [x, 0.329, 0], [4.049, 1.082, 1.378]);
    for (let i = 0; i < 6; i++) {
      const centre = x - 1.677 + i * 0.667;
      b.rock([centre, 0.979, r.range(-0.151, 0.151)], [0.881, 0.758, 0.896], foliage[0]!);
      b.rock(
        [centre, r.range(1.534, 1.796), r.range(-0.135, 0.145)],
        [0.723, r.range(0.61, 0.874), 0.767],
        r.pick(foliage.slice(1, 4)),
      );
      if (i % 2 === 0) b.rock([centre + 0.217, 1.27, 0.546], [0.592, 0.594, 0.522], foliage[2]!);
    }
    save(edge ? 'bound44' : 'hedge');
  }
  for (let i = 0; i < 7; i++) {
    const h = r.range(3.9, 8.73),
      x = r.range(-4, 4),
      z = r.range(-2.2, 2.2);
    cyl(wood, [x, h * 0.25, z], 0.147, 0.253, h * 0.829, 5);
    b.rock([x, h * 0.68, z], [2.4, h * 0.571, 2.424], r.pick(foliage.slice(0, 3)));
    b.rock([x - 0.437, h, z], [1.872, h * 0.378, 1.927], r.pick(foliage));
  }
  save('skyline');
  for (let i = 0; i < 7; i++)
    b.rock([r.range(-1.3, 1.3), r.range(0.4, 2.017), r.range(-0.665, 0.684)], [1.575, 1.921, 1.54], r.pick(stone));
  save('headrock');
  for (const s of side) block(wood, [s * 1.45, 0.824, 0], [0.186, 2.26, 0.206]);
  for (const y of [0.614, 1.381]) {
    block(0xe2d4b8, [0, y, 0.131], [4, 0.292, 0.129]);
    for (let k = 0; k < 6; k++)
      for (const s of side) block(0x954132, [(k - 2.5) * 0.685, y, 0.203 * s], [0.25, 0.285, 0.145], [0, 0, -0.196]);
  }
  save('barrier');
  beam(0x775640, [-2, 0.071, 0], [2, 0.071, 0], 0.027);
  for (const x of [-1, 1]) {
    cyl(0xb5492f, [x, 0.101, 0], 0.121, 0.167, 0.296, 9);
    cyl(0xf0dbaf, [x, 0.129, 0], 0.144, 0.153, 0.104, 9);
  }
  save('ropeBuoy');
  for (let k = 0; k < 12; k++)
    b.rock([r.range(-1.31, 1.31), r.range(0, 0.082), r.range(-0.7, 0.7)], [0.21, 0.17, 0.23], r.pick(stone));
  save('loose_stone');
  for (let k = 0; k < 20; k++)
    b.rock([r.range(0.2, 2.8), r.range(0.23, 2.72), 0.223], [0.393, 0.492, 0.139], r.pick(foliage));
  save('vine');
  // Ciuffi d'erba da tre vertici per stelo.
  for (const crop of [true, false]) {
    const pos: number[] = [];
    for (let k = 0; k < (crop ? 72 : 22); k++) {
      const x = r.range(-0.637, 0.637),
        z = r.range(-1.338, 1.338),
        h = r.range(0.51, 1.041) * (crop ? 1 : 0.52);
      const a = r.range(0, pi * 2),
        u = 0.081 * Math.sin(a),
        v = 0.081 * Math.cos(a);
      pos.push(x - u, -0.148, z - v, x + u, -0.148, z + v, x + 0.164, h, z - 0.077);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    b.add(geo, crop ? 0xf9eecc : 0x758647, [0, 0, 0]);
    save(crop ? 'crop' : 'wild', crop);
  }
}
