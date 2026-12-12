/** Veicoli civili del borgo. Profili per sezioni, asse longitudinale +X. */
import * as T from 'three';
import { Parts } from './coast';

const rubber = 0x232327,
  iron = 0x353639,
  silver = 0xaaa998,
  leather = 0x543a2b;
const pi = Math.PI;
const signs = [-1, 1];
type Section = [number, number, number, number, number];

/** Sezioni di scocca trapezoidali con spigoli smussati e montanti inclinati. */
function hull(b: Parts, c: number, profiles: Section[]) {
  const pos: number[] = [];
  for (const [x, y, t, w, r] of profiles) {
    const bevel = Math.min(0.09, 0.23 * (t - y));
    for (const [dy, z] of [
      [y, -w + 0.09],
      [y + bevel, -w],
      [t - bevel, -r],
      [t, -r + 0.1],
      [t, r - 0.1],
      [t - bevel, r],
      [y + bevel, w],
      [y, w - 0.09],
    ])
      pos.push(x, dy, z);
  }
  const triangles: number[] = [];
  for (let k = 0; k < profiles.length - 1; k++)
    for (let j = 0; j < 8; j++) {
      const a = 8 * k + j,
        d = 8 * k + ((j + 1) % 8);
      triangles.push(a, d, a + 8, a + 8, d, d + 8);
    }
  const e = pos.length / 3 - 8;
  for (let j = 1; j < 7; j++) triangles.push(0, j + 1, j, e, e + j, e + j + 1);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(triangles);
  b.add(g, c, [0, 0, 0]);
}

function wheels(b: Parts, x: number, r: number, z: number, paint: number, burnt: boolean) {
  for (const s of signs) {
    const t = r * 0.66;
    const ring = (col: number, rad: number, k: number, h: number, n = 14) =>
      b.cylinder(col, [x, r, s * (z + k)], rad, rad, h, n, [pi / 2, 0, 0]);
    ring(rubber, r, 0, t);
    ring(iron, r * 0.81, t * 0.49, 0.04);
    ring(paint, r * 0.62, t * 0.56, 0.045);
    ring(burnt ? leather : silver, r * 0.325, t * 0.64, 0.09, 10);
    for (let i = 0; i < 6; i++)
      b.cylinder(
        iron,
        [x + r * 0.448 * Math.cos((i * pi) / 3), r + r * 0.448 * Math.sin((i * pi) / 3), s * (z + t * 0.65)],
        0.022,
        0.022,
        0.021,
        5,
        [pi / 2, 0, 0],
      );
    // Parafango curvo in lamiera.
    const a = r * 1.14;
    for (let i = 0; i < 8; i++) {
      const angle = ((i + 0.5) * pi) / 8;
      b.block(
        paint,
        [x + a * Math.cos(angle), r + a * Math.sin(angle), z * s],
        [a * 0.407, 0.086, t + 0.115],
        [0, 0, angle - pi / 2],
      );
    }
  }
}

export function transportKit(b: Parts, save: (id: string) => void) {
  for (const wreck of [false, true]) {
    const body = wreck ? 0x733e29 : 0x566255;
    const top = wreck ? 0x4f342b : 0x788071;
    const trim = wreck ? 0x724532 : 0x9d8b63;
    const glass = wreck ? 0x1e1e1c : 0x344a50;
    b.block(iron, [0, 0.57, 0], [6.02, 0.29, 1.66]);
    for (const x of [-2.32, -1.23, 2.14]) wheels(b, x, 0.472, 0.964, body, wreck);
    hull(b, body, [
      [0.28, 0.6, 1.72, 0.94, 0.96],
      [1.68, 0.6, 1.72, 0.96, 0.96],
      [1.89, 0.73, 1.48, 0.9, 0.91],
      [2.98, 0.79, 1.37, 0.68, 0.67],
    ]);
    hull(b, glass, [
      [0.33, 1.67, 2.27, 0.91, 0.85],
      [1.51, 1.67, 2.27, 0.93, 0.84],
      [1.79, 1.67, 1.75, 0.93, 0.91],
    ]);
    hull(b, top, [
      [0.22, 2.22, 2.34, 0.9, 0.9],
      [0.44, 2.23, 2.41, 0.99, 0.88],
      [1.44, 2.23, 2.4, 0.99, 0.88],
      [1.67, 2.23, 2.32, 0.93, 0.9],
    ]);
    b.block(body, [0.31, 1.93, 0], [0.12, 0.62, 1.77]);
    b.block(iron, [2.993, 1.1, 0], [0.08, 0.61, 1.04]);
    for (let i = -6; i <= 6; i++) b.block(top, [3.05, 1.1, i * 0.079], [0.04, 0.59, 0.035]);
    for (const x of [-3.19, 3.14]) b.block(iron, [x, 0.61, 0], [0.16, 0.19, 2.31]);
    for (const s of signs) {
      b.line(body, [1.78, 1.63, s * 0.886], [1.48, 2.29, s * 0.83], 0.063);
      b.block(body, [0.49, 1.94, 0.88 * s], [0.25, 0.62, 0.126]);
      b.block(body, [1, 1.28, s * 0.968], [1.05, 0.84, 0.054]);
      b.block(trim, [0.75, 1.56, s * 1.01], [0.225, 0.052, 0.04]);
      b.block(iron, [0.89, 0.527, s * 1.04], [1.31, 0.1, 0.38]);
      for (let i = 0; i < 7; i++)
        b.block(iron, [1.96 + i * 0.089, 1.239, s * (0.905 - 0.017 * i)], [0.035, 0.199, 0.027], [0, 0, -0.17]);
      b.cylinder(iron, [2.769, 1.14, 0.91 * s], 0.159, 0.163, 0.22, 10, [0, 0, -pi / 2]);
      b.cylinder(wreck ? 0x19181a : 0xead8a6, [2.895, 1.14, 0.91 * s], 0.126, 0.148, 0.06, 10, [0, 0, -pi / 2]);
      // Ferramenta della sponda, maniglie, fanali incassati e paraspruzzi in gomma.
      b.block(iron, [-3.215, 0.8, 0.89 * s], [0.124, 0.203, 0.309]);
      b.cylinder(wreck ? 0x592f28 : 0xb32c1e, [-3.29, 0.8, 0.89 * s], 0.081, 0.081, 0.056, 10, [0, 0, pi / 2]);
      b.block(rubber, [-2.919, 0.422, s * 0.939], [0.062, 0.523, 0.384], [0, 0, -0.147]);
      b.block(body, [-3.248, 1.286, s * 0.648], [0.046, 0.67, 0.104]);
      b.block(iron, [-3.246, 1.519, s * 0.961], [0.062, 0.164, 0.159]);
      for (const y of [1.093, 1.302, 1.515])
        b.cylinder(trim, [-3.286, y, s * 0.648], 0.025, 0.025, 0.032, 6, [0, 0, pi / 2]);
      b.block(iron, [-3.272, 1.013, s * 0.647], [0.084, 0.076, 0.234]);
      b.line(iron, [-3.269, 1.523, s * 0.958], [-3.371, 1.347, s * 0.962], 0.027);
      b.line(iron, [1.55, 1.77, 0.98 * s], [1.48, 2.02, 1.25 * s], 0.025);
      b.block(iron, [1.48, 2.03, 1.26 * s], [0.05, 0.215, 0.144]);
    }
    const timber = wreck ? [0x472f27, 0x382a23, 0x634031] : [0x856041, 0x917455, 0x987754];
    for (let i = 0; i < 11; i++) b.block(b.rng.pick(timber), [-1.46, 0.94, (i - 5) * 0.188], [3.56, 0.127, 0.18]);
    for (const s of signs) {
      for (let i = 0; i < 3; i++) {
        const l = wreck && i === 2 ? 2.36 : 3.47;
        b.block(timber[i]!, [-3.18 + l / 2, 1.1 + i * 0.208, s * 1.041], [l, 0.19, 0.09]);
        b.block(timber[2 - i]!, [s * 1.734 - 1.446, 1.1 + i * 0.208, 0], [0.089, 0.19, 2.113]);
      }
      for (let i = 0; i < 5; i++) {
        const x = -3.12 + i * 0.832;
        b.block(top, [x, 1.266, s * 1.1], [0.099, 0.783, 0.064]);
        for (const y of [1.1, 1.51]) b.block(iron, [x, y, s * 1.14], [0.04, 0.04, 0.027]);
      }
      b.block(iron, [-3.254, 0.934, s * 0.648], [0.057, 0.144, 0.24]);
    }
    b.block(body, [-3.174, 1.629, 0], [0.131, 0.058, 2.163]);
    b.block(iron, [-3.225, 0.816, 0], [0.106, 0.189, 0.532]);
    b.block(iron, [-3.192, 0.495, 0], [0.223, 0.189, 0.124]);
    b.add(new T.TorusGeometry(0.09, 0.024, 5, 10), iron, [-3.314, 0.441, 0]);
    for (let k = 0; k < 15; k++)
      b.block(k % 2 ? timber[0]! : trim, [-3.226, 1.047 + (k % 3) * 0.208 + (k % 5) * 0.028, -0.792 + ((k * 7) % 15) * 0.113], [0.005, 0.008, 0.132 + (k % 4) * 0.063]);
    // Archi del telone e rotoli in tela.
    for (const x of wreck ? [-0.1] : [-3, -1.53, -0.05]) {
      for (const s of signs) {
        b.line(top, [x, 1.56, 1.04 * s], [x, 2.094, 1.04 * s], 0.035);
        b.line(top, [x, 2.094, 1.04 * s], [x, 2.41, 0.62 * s], 0.036);
      }
      b.line(top, [x, 2.41, -0.62], [x, 2.41, 0.62], 0.036);
    }
    if (!wreck)
      for (const [x, z, r] of [
        [-0.56, -0.49, 0.38],
        [-0.76, 0.37, 0.45],
        [-1.65, -0.42, 0.34],
      ]) {
        b.cylinder(0x958465, [x, 1.03 + r, z], r, r, 0.99, 10, [0, 0, pi / 2]);
        for (const a of [-0.3, 0.3])
          b.cylinder(leather, [x + a, 1.03 + r, z], r + 0.012, r + 0.012, 0.066, 10, [0, 0, pi / 2]);
      }
    save(wreck ? 'lorry_wreck' : 'lorry');
  }
  for (const blue of [false, true]) {
    const paint = blue ? 0x314e61 : 0x5b3937;
    const gloss = blue ? 0x587184 : 0x804d45;
    const tyre = 0x22262b;
    b.block(tyre, [0, 0.41, 0], [3.82, 0.21, 1.39]);
    hull(b, paint, [
      [-2.15, 0.42, 0.71, 0.67, 0.67],
      [-1.78, 0.41, 1.01, 0.81, 0.78],
      [-0.8, 0.4, 1.055, 0.83, 0.8],
      [0.74, 0.4, 1.053, 0.83, 0.8],
      [1.95, 0.49, 0.977, 0.56, 0.52],
      [2.12, 0.5, 0.88, 0.49, 0.46],
    ]);
    hull(b, 0x263e48, [
      [-1.59, 1.018, 1.081, 0.781, 0.699],
      [-1.087, 1.018, 1.555, 0.794, 0.675],
      [0.367, 1.018, 1.555, 0.794, 0.675],
      [0.771, 1.018, 1.083, 0.786, 0.699],
    ]);
    hull(b, gloss, [
      [-1.24, 1.51, 1.56, 0.724, 0.658],
      [-0.912, 1.5, 1.66, 0.745, 0.66],
      [0.185, 1.5, 1.65, 0.739, 0.644],
      [0.52, 1.5, 1.559, 0.705, 0.629],
    ]);
    for (const x of [-1.422, 1.408]) wheels(b, x, 0.36, 0.805, tyre, false);
    for (const s of signs) {
      for (const [x, u] of [
        [-1.58, -1.08],
        [-0.428, -0.428],
        [0.745, 0.389],
      ])
        b.line(paint, [x, 1, s * 0.762], [u, 1.544, s * 0.654], 0.057);
      b.block(silver, [-0.276, 1.024, s * 0.809], [2.26, 0.034, 0.04]);
      b.block(tyre, [0, 0.378, s * 0.814], [2.1, 0.105, 0.27]);
      b.block(iron, [-0.36, 0.74, s * 0.836], [0.018, 0.58, 0.021]);
      for (const x of [-0.66, 0.14]) b.block(silver, [x, 0.9, s * 0.852], [0.147, 0.038, 0.033]);
      b.cylinder(tyre, [1.87, 0.92, 0.674 * s], 0.131, 0.109, 0.248, 12, [0, 0, -pi / 2]);
      b.cylinder(0xffe6b2, [2, 0.92, 0.674 * s], 0.109, 0.121, 0.043, 12, [0, 0, -pi / 2]);
      b.block(0xbe4238, [-2.16, 0.634, 0.56 * s], [0.084, 0.111, 0.14]);
      b.block(silver, [s * 2.166, 0.438, 0], [0.117, 0.106, 1.799]);
    }
    b.block(tyre, [2.117, 0.736, 0], [0.084, 0.56, 0.828], [0, 0, 0.109]);
    for (let i = -5; i <= 5; i++) b.block(silver, [2.164, 0.737, i * 0.079], [0.034, 0.557, 0.024], [0, 0, 0.109]);
    b.block(silver, [1.38, 1.025, 0], [1.209, 0.033, 0.044], [0, 0, -0.07]);
    b.cylinder(tyre, [-2.061, 0.942, 0], 0.352, 0.352, 0.22, 14, [0, 0, 1.38]);
    b.cylinder(paint, [-2.165, 0.964, 0], 0.221, 0.221, 0.106, 14, [0, 0, 1.38]);
    save(blue ? 'saloon_blue' : 'saloon');
  }
}
