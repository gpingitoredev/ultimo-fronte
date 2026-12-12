/** Kit costiero originale. Un lotto di geometria per modello, riutilizzato da tutte le istanze. */
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PIER, POST_ROWS, Rng } from '@uf/shared';

type Point = [number, number, number];
const vec = (p: Point) => new T.Vector3(...p);
const wood = [0x86684b, 0x957958, 0x786146, 0xa18b6b, 0x8c724f];
const stone = [0x786f62, 0x625e56, 0x858074, 0xa69e86, 0x70685c];

export class Parts {
  readonly rng = new Rng(194406);
  private parts: T.BufferGeometry[] = [];

  add(g: T.BufferGeometry, color: number, pos: Point, rot: Point = [0, 0, 0]) {
    const geo = g.index ? g.toNonIndexed() : g;
    if (g.index) g.dispose();
    geo.deleteAttribute('uv');
    geo.computeVertexNormals();
    geo.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rot, 'YXZ')));
    geo.translate(...pos);
    const c = new T.Color(color);
    const a = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
    geo.setAttribute('color', new T.BufferAttribute(a, 3));
    this.parts.push(geo);
  }
  block(c: number, pos: Point, dims: Point, rot?: Point) {
    this.add(new T.BoxGeometry(...dims), c, pos, rot);
  }
  cylinder(c: number, pos: Point, top: number, bottom: number, height: number, n = 9, rot?: Point) {
    this.add(new T.CylinderGeometry(top, bottom, height, n), c, pos, rot);
  }
  line(c: number, a: Point, b: Point, radius: number, n = 6) {
    const dir = vec(b).sub(vec(a));
    const r = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().normalize());
    const tube = new T.CylinderGeometry(radius, radius, dir.length(), n).applyQuaternion(r);
    this.add(tube, c, vec(a).lerp(vec(b), .5).toArray());
  }
  rock(p: Point, size: Point, color: number, detail = 0) {
    const g = new T.DodecahedronGeometry(1, detail);
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
      const k = .99 + .09 * Math.sin(x * 12 + y * 5 + z * 7);
      a.setXYZ(i, k * x + .19 * y, k * y, k * z);
    }
    this.add(g.scale(...size), color, p, [0, this.rng.range(-.3, .3), 0]);
  }
  finish(name: string) {
    const g = mergeGeometries(this.parts)!;
    this.parts.forEach(p => p.dispose());
    this.parts.length = 0;
    const material = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .88 });
    material.name = name;
    return { geometry: g, material };
  }
}

function pier(b: Parts) {
  const pitch = PIER.length / 64;
  for (let i = 0; i < 64; ++i) {
    const z = -PIER.length / 2 + pitch * (i + .5);
    const drift = b.rng.range(-.055, .055);
    b.block(b.rng.pick(wood), [drift, -.059, z], [PIER.width, .115, pitch - .013], [0, drift * .06, 0]);
    for (const x of [-1.04, 1.04]) b.cylinder(0x3c3930, [x, 0, z], .019, .02, .006, 6);
    if (i % 3 === 0) {
      b.block(0x68543c, [drift, .0005, z + .05], [b.rng.range(.35, 1.9), .002, .008]);
    }
  }
  for (const s of [-1, 1]) b.block(0x52432f, [s * 1.04, -.32, 0], [.23, .42, PIER.length]);
  for (const z of POST_ROWS) {
    b.block(0x51412e, [0, -.26, z], [2.83, .21, .22]);
    for (const s of [-1, 1]) {
      const x = 1.29 * s;
      b.cylinder(0x403b2e, [x, -1.32, z], .135, .166, 2.03);
      b.cylinder(0x776047, [x, .055, z], .12, .14, .75);
      b.cylinder(0xb39a70, [x, .433, z], .11, .117, .015);
      b.cylinder(0x383b38, [x, .34, z], .126, .129, .064);
      for (let i = 0; i < 3; i++) b.add(new T.TorusGeometry(.137, .019, 5, 11),
        0xb19a71, [x, .14 + i * .035, z], [Math.PI / 2, 0, 0]);
      b.line(0x594731, [x, -.93, z], [x, -.24, z - Math.sign(z) * 1.13], .067);
    }
  }
  // Cima avvolta sul tavolato, con un'estremità lasca.
  for (let j = 0; j < 5; j++) b.add(new T.TorusGeometry(.11 + .034 * j, .018, 5, 16),
    0xbfa37a, [.8, .024, 6.35], [Math.PI / 2, 0, 0]);
  b.line(0xbfa37a, [.59, .022, 6.25], [.27, .02, 6.77], .017);
}

function dory(b: Parts) {
  // Fasciame sovrapposto, chiglia, prua rialzata e doppio filetto.
  const stations = [[-2.14, .53, .58], [-1.55, .81, .63], [-.3, .93, .69],
    [.86, .79, .76], [1.71, .5, .82], [2.51, .042, .93]];
  const widths = [1, 1.02, .96, .79, .53, .26, 0];
  const colors = [0x69402c, 0xe7d4a0, 0x456964, 0x526e66, 0x79553b, 0x865d42];
  function p(i: number, k: number, s: number): Point {
    const [z, w, h] = stations[i];
    return [s * w * widths[k], -.15 + (h + .15) * (k / 6) + .09 * Math.sin(k / 6 * Math.PI) - z * .07, z];
  }
  function quad(a: Point, d: Point, e: Point, f: Point, color: number) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([...a, ...d, ...e, ...a, ...e, ...f], 3));
    b.add(g, color, [0, 0, 0]);
  }
  for (let i = 0; i < stations.length - 1; ++i) {
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
      const a = p(i, k, s), d = p(i + 1, k, s), e = p(i + 1, k + 1, s), f = p(i, k + 1, s);
      if (s === 1) quad(a, f, e, d, colors[k]);
      else quad(a, d, e, f, colors[k]);
      if (k === 1 || k === 4) b.line(k === 1 ? 0xb89965 : 0x4c3729, a, d, .021);
    }
    b.line(0x462e23, p(i, 6, 1), p(i + 1, 6, 1), .064);
  }
  for (const i of [0, 5]) {
    for (let k = 0; k < 5; ++k) {
      const s = i === 0 ? 1 : -1;
      quad(p(i, k, -s), p(i, k + 1, -s), p(i, k + 1, s), p(i, k, s), 0x76513a);
    }
    const tip = new T.BufferGeometry();
    const s = i === 0 ? 1 : -1;
    tip.setAttribute('position', new T.Float32BufferAttribute([...p(i, 5, -s), ...p(i, 6, 1), ...p(i, 5, s)], 3));
    b.add(tip, 0x76513a, [0, 0, 0]);
    b.line(0x4d3023, p(i, 0, 1), p(i, 6, 1), .054);
  }
}

export function coastKit() {
  const b = new Parts();
  const kit = new Map<string, ReturnType<Parts['finish']>[]>();
  function save(key: string) { kit.set(key, [b.finish(key)]); }
  pier(b);
  save('pier');
  dory(b);
  save('dory');
  b.rock([0, .18, 0], [1.32, 1.02, 1.08], 0x807d72, 1);
  b.rock([1.37, .1, .34], [.78, .54, .77], 0x5d5c53);
  b.rock([-.72, .12, .93], [.62, .44, .54], 0x999381);
  save('granite');
  b.line(0x907153, [-1.5, .07, -.06], [1.46, .16, .08], .179, 9);
  b.line(0xbda381, [-.78, .09, 0], [-.38, .36, -.17], .067);
  b.line(0x725743, [.26, .12, 0], [.95, .09, .31], .082);
  b.cylinder(0xc0a37a, [1.461, .16, .08], .153, .15, .02, 9, [0, 0, Math.PI / 2]);
  save('driftwood');
  for (let n = 0; n < 8; n++) {
    const r = b.rng.range(.042, .152);
    b.rock([b.rng.range(-.86, .86), -.019, b.rng.range(-.4, .4)], [r, r * .62, r * .75], b.rng.pick(stone));
  }
  save('shingle');
  for (let n = 0; n < 21; n++) {
    const x = b.rng.range(-.41, .41), z = b.rng.range(-.3, .3), h = b.rng.range(.28, .76);
    const blade = new T.ConeGeometry(.053, h, 3, 1, true);
    b.add(blade, b.rng.pick([0x9c924f, 0xbaac70, 0x858048, 0x726f40]),
      [x, h * .31, z], [z, n * 1.3, -x - .27]);
  }
  save('marram');
  return kit;
}

/** Promontorio fuori dall’area giocabile, punto di orientamento verso il mare. */
export function headland(): T.Mesh {
  const b = new Parts();
  for (let i = 0; i < 25; ++i) {
    const x = b.rng.range(-28, 29), z = b.rng.range(-17, 15);
    b.rock([x, -.8, z], [10, 4 + 8 * Math.exp(-.0028 * (x * x + z * z)), 8], b.rng.pick(stone), 1);
  }
  b.cylinder(0x68665d, [0, 4, 0], 7, 11, 12, 11);
  b.cylinder(0xdacdaa, [0, 19, 0], 2.37, 3.78, 20, 16);
  b.cylinder(0xa64130, [0, 23, 0], 2.71, 3.01, 4, 16);
  b.cylinder(0xb79270, [0, 10.1, 0], 4.12, 4.37, 1.05, 16);
  for (const y of [14, 18, 22, 26]) {
    const radius = 3.81 - (y - 9) * .0705;
    for (let j = 0; j < 4; ++j) {
      const a = j * Math.PI / 2 + Math.PI / 16;
      b.block(0x3a403e, [radius * Math.sin(a), y, radius * Math.cos(a)], [.7, 1.25, .16], [0, a, 0]);
    }
  }
  b.cylinder(0x393e3d, [0, 29, 0], 3.4, 2.7, 1, 16);
  b.cylinder(0xe4b972, [0, 31, 0], 1.9, 1.9, 3.1, 12);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    b.cylinder(0x333635, [Math.cos(a) * 1.92, 31, Math.sin(a) * 1.92], .103, .103, 3.1, 5);
    b.cylinder(0x353934, [Math.cos(a) * 3, 30, Math.sin(a) * 3], .06, .06, 1.25, 4);
  }
  b.add(new T.TorusGeometry(3, .083, 4, 12), 0x353934, [0, 30.6, 0], [Math.PI / 2, 0, 0]);
  b.cylinder(0xa5422a, [0, 33.65, 0], .25, 2.64, 2.4, 12);
  b.cylinder(0x272e2c, [0, 35.6, 0], .08, .135, 2.5);
  const part = b.finish('Pointe du phare');
  const obj = new T.Mesh(part.geometry, part.material);
  obj.name = 'Phare';
  obj.position.set(-121, 0, 151);
  return obj;
}
