/**
 * Grafica di Dog Green: terreno con sei superfici, flotta all'orizzonte, mare e cielo coperto del mattino.
 * I pezzi vengono da Blender (tools/blender/build_omaha.py), la disposizione da @uf/shared.
 */
import * as THREE from 'three';
import { OMAHA, Rng, omahaHeight, omahaSurface, type MapDef, type OmahaSurface, type Placement, type TerrainDef } from '@uf/shared';
import { instancePlacements, loadKit, loadTexture, type ModulePart } from './borgo';
import { Parts } from './coast';
import type { Environment } from './environment';
import { Surf } from './surf';
import { villageKit } from './village';

export async function buildOmahaMeshes(map: MapDef, renderer: THREE.WebGLRenderer): Promise<THREE.Group> {
  const group = new THREE.Group();
  group.name = 'omaha';
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const [kit, extra] = await Promise.all([loadKit('/models/borgo/modules.glb', aniso), loadKit('/models/omaha/pezzi.glb', aniso)]);
  for (const [name, parts] of extra) kit.set(name, parts);
  const plaster = kit.get('wall')!.find((p) => p.material.name === 'plaster')!.material;
  kit.set('chest44', villageKit(plaster).get('chest44')!);
  const { boat, gate } = map.actors!;
  instancePlacements(group, kit, (map.placements ?? []).filter((p) => p !== boat), new Set(['concertina', 'grass_tuft', 'reeds', 'beach_debris', 'barbed_wire']));
  for (const name of ['dry_grass', 'reed', 'paint']) {
    group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.name !== name || m.side === THREE.DoubleSide) return;
      m.side = THREE.DoubleSide;
      if (name !== 'paint') m.color.multiplyScalar(0.62); // erba bagnata, sotto un cielo grigio
    });
  }
  group.add(buildGround(), fleet(), boatActor(kit, boat), gateActor(kit, gate));
  return group;
}

/** La barca della squadra: scafo e rampa separati, perché la rampa cade durante lo sbarco. */
function boatActor(kit: Map<string, ModulePart[]>, at: Placement): THREE.Group {
  const boat = new THREE.Group(), ramp = new THREE.Group();
  boat.name = 'barca';
  ramp.name = 'rampa';
  ramp.position.set(0, 0.2, HINGE);
  for (const { geometry, material } of kit.get('lca')!) {
    // i triangoli tutti davanti alla cerniera e stretti sono la rampa; i cavi (metallo) non servono
    const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.getAttribute('position');
    const front: number[] = [], hull: number[] = [];
    for (let i = 0; i < p.count; i += 3) {
      const t = [i, i + 1, i + 2], isRamp = t.every((k) => p.getZ(k) > HINGE - 0.2 && Math.abs(p.getX(k)) < 0.8);
      (isRamp ? front : hull).push(...t);
    }
    const add = (to: THREE.Group, list: number[], dz: number) => {
      if (!list.length) return;
      const part = g.clone();
      part.setIndex(list);
      if (dz) part.translate(0, -0.2, -dz);
      const m = new THREE.Mesh(part, material);
      m.castShadow = m.receiveShadow = true;
      to.add(m);
    };
    add(boat, hull, 0);
    if (material.name !== 'metal') add(ramp, front, HINGE);
  }
  // soglia tra il pagliolo e la cerniera: senza, si vedrebbe il mare sotto i piedi
  const paint = kit.get('lca')!.find((p) => p.material.name === 'paint')!.material;
  const sill = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.34, 1.1), paint);
  sill.position.set(0, 0.06, HINGE - 0.45);
  sill.receiveShadow = true;
  boat.add(ramp, sill);
  boat.position.set(at.x, at.y, at.z);
  boat.rotation.y = at.ry;
  return boat;
}
const HINGE = 4.95;

/** Il tratto di muro e il filo che chiudono il varco: si nascondono quando saltano. */
function gateActor(kit: Map<string, ModulePart[]>, gate: readonly Placement[]): THREE.Group {
  const group = new THREE.Group();
  group.name = 'sbarramento';
  group.visible = false;
  for (const p of gate) for (const { geometry, material } of kit.get(p.m)!) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(p.x, p.y, p.z);
    m.rotation.y = p.ry;
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

// ------------------------------------------------------------------ terreno

const KINDS: OmahaSurface[] = ['sand', 'shingle', 'road', 'grass', 'marsh', 'dirt'];

/** Griglia di 1 m dove si gioca, maglie sempre più larghe fino all'orizzonte. */
function buildGround(): THREE.Mesh {
  const wide = [4, 9, 16, 26, 42, 70, 120, 210, 380, 700, 1300];
  const axis = (a: number, b: number) => [...wide.map((d) => a - d).reverse(), ...Array.from({ length: b - a + 1 }, (_, i) => a + i), ...wide.map((d) => b + d)];
  const xs = axis(OMAHA.x0 - 14, OMAHA.x1 + 14), zs = axis(OMAHA.z0 - 10, OMAHA.z1 + 14);
  const nx = xs.length, nz = zs.length;
  const pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
  const raw = new Float32Array(nx * nz * 6);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = xs[i]!, z = zs[j]!;
      pos.set([x, Math.max(-40, omahaHeight(x, z)), z], k * 3);
      uv.set([x, -z], k * 2);
      raw[k * 6 + KINDS.indexOf(omahaSurface(x, z))] = 1;
    }
  }
  // i confini tra le superfici si sfumano di un metro o due
  let w = raw;
  for (let pass = 0; pass < 2; pass++) {
    const o = new Float32Array(w.length);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * nx + i, l = j * nx + Math.max(0, i - 1), r = j * nx + Math.min(nx - 1, i + 1), u = Math.max(0, j - 1) * nx + i, d = Math.min(nz - 1, j + 1) * nx + i;
      for (let c = 0; c < 6; c++) o[a * 6 + c] = (w[a * 6 + c]! * 2 + w[l * 6 + c]! + w[r * 6 + c]! + w[u * 6 + c]! + w[d * 6 + c]!) / 6;
    }
    w = o;
  }
  const w1 = new Float32Array(nx * nz * 3), w2 = new Float32Array(nx * nz * 3);
  for (let k = 0; k < nx * nz; k++) {
    w1.set(w.subarray(k * 6, k * 6 + 3), k * 3);
    w2.set(w.subarray(k * 6 + 3, k * 6 + 6), k * 3);
  }
  const index: number[] = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i;
    index.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('kindA', new THREE.BufferAttribute(w1, 3));
  geo.setAttribute('kindB', new THREE.BufferAttribute(w2, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, groundMaterial());
  mesh.name = 'terrain';
  mesh.receiveShadow = true;
  return mesh;
}

function groundMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map: loadTexture('/textures/dirt.png'), normalMap: loadTexture('/textures/cobble_n.png', true, false), roughness: 0.95 });
  mat.name = 'spiaggia';
  mat.onBeforeCompile = (s) => {
    s.uniforms.sandMap = { value: loadTexture('/textures/sand.png') };
    s.uniforms.cobbleMap = { value: loadTexture('/textures/cobble.png') };
    const vary = 'varying vec3 vA;\nvarying vec3 vB;\nvarying float vH;\n';
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 kindA;\nattribute vec3 kindB;\n${vary}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = kindA; vB = kindB; vH = position.y;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${vary}uniform sampler2D sandMap;\nuniform sampler2D cobbleMap;\nfloat grey(vec3 c) { return dot(c, vec3(.33)); }`)
      .replace('#include <map_fragment>', `
        vec3 dirtC = texture2D(map, vMapUv * .55).rgb;
        float big = texture2D(map, vMapUv * .037).g, mid = texture2D(map, vMapUv * .13).r;
        vec3 sandC = texture2D(sandMap, vMapUv * .42).rgb;
        // sabbia della bassa marea: grigia, a chiazze, scura e lucida dove l'acqua si è appena ritirata
        sandC = mix(sandC, vec3(grey(sandC)), .42) * vec3(.68, .68, .70) * (.82 + .36 * big);
        float wet = vA.x * (.3 + .7 * (1. - smoothstep(.25, 1.25, vH + (mid - .45) * .5)));
        sandC *= mix(vec3(1.), vec3(.47, .48, .51), wet);
        // ciottoli: la stessa pietra del selciato, più piccola e più chiara
        vec3 stones = vec3(grey(texture2D(cobbleMap, vMapUv * 2.6).rgb)) * vec3(1.0, .97, .92) * (.75 + .5 * mid);
        vec3 road = mix(vec3(grey(texture2D(cobbleMap, vMapUv * .62).rgb)) * vec3(.86, .84, .8), dirtC * .8, .3 + .4 * mid);
        vec3 grass = mix(vec3(.135, .145, .062), vec3(.31, .275, .14), smoothstep(.2, .62, big * .8 + mid * .5)) * (.72 + .6 * grey(dirtC));
        vec3 marsh = mix(dirtC * vec3(.5, .52, .38), grass, .45);
        diffuseColor.rgb *= sandC * vA.x + stones * vA.y + road * vA.z + grass * vB.x + marsh * vB.y + dirtC * .8 * vB.z;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .38, wet * .85);')
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = texture2D(normalMap, vNormalMapUv * (vA.y > .4 ? 2.6 : .62)).xyz * 2. - 1.;
        mapN.xy *= normalScale * (vA.y * 1.1 + vA.z * .5);
        normal = normalize(tbn * mapN);`);
  };
  return mat;
}

/** Navi e palloni di sbarramento: sagome che la foschia stinge. */
function fleet(): THREE.Mesh {
  const b = new Parts(), rng = new Rng(606);
  const grey = 0x3c4646;
  for (let i = 0; i < 13; i++) {
    const x = -760 + i * 125 + rng.range(-35, 35), z = -rng.range(560, 1150), L = rng.pick([70, 95, 130]);
    b.block(grey, [x, 2.5, z], [L, 8, 10]);
    b.block(grey, [x + L * 0.46, 4, z], [L * 0.12, 8, 7]);
    for (const [dx, w, h] of [[-0.1, 0.24, 7], [0, 0.1, 14], [-0.25, 0.07, 11], [0.25, 0.1, 5]] as const) b.block(grey, [x + L * dx, 6 + h / 2, z], [L * w, h, 7]);
    for (const dx of [-0.05, 0.12]) b.cylinder(grey, [x + L * dx, 20, z], 0.3, 0.5, 24, 5);
    if (rng.chance(0.4)) b.rock([x + 20, rng.range(120, 190), z], [11, 4.4, 4.4], 0x6d7674, 1);
  }
  const { geometry, material } = b.finish('Flotta');
  const m = new THREE.Mesh(geometry, material);
  m.name = 'Flotta';
  return m;
}

// ------------------------------------------------------------------ mare

/**
 * Il mare della Normandia guarda a sud: qui si gira di mezzo giro e si sposta sulla riva di Omaha.
 * Coordinate del mare: x' = -x, z' = -z - SHIFT.
 */
const SHIFT = 98;
export class OmahaSea {
  readonly mesh = new THREE.Group();
  private readonly surf: Surf;

  constructor(t: TerrainDef) {
    const turned: TerrainDef = { half: t.half, seaLevel: t.seaLevel!, paved: () => 0, height: (x, z) => t.height(-x, -z - SHIFT) };
    // mattina coperta: acqua grigio-verde, niente blu
    this.surf = new Surf(turned, { shallow: 0x5c6d66, deep: 0x304547, foam: 0xc6ccc4 });
    this.surf.mesh.rotation.y = Math.PI;
    this.surf.mesh.position.z = -SHIFT;
    // l'acqua rimasta nei canaletti
    const pools = new THREE.Mesh(
      new THREE.PlaneGeometry(OMAHA.x1 - OMAHA.x0 + 20, 70).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x4c5753, roughness: 0.12, transparent: true, opacity: 0.8, depthWrite: false }),
    );
    pools.position.set(0, t.seaLevel! + 0.004, -108);
    pools.name = 'Pozze';
    pools.renderOrder = -3;
    this.mesh.add(this.surf.mesh, pools);
  }

  update(dt: number): void {
    this.surf.update(dt);
  }

  splash(x: number, z: number, strength: number): void {
    this.surf.splash(-x, -z - SHIFT, strength);
  }
}

// ------------------------------------------------------------------ cielo e luce

/** Mattina coperta: nuvole disegnate a rumore, sole velato basso a est, foschia sul mare. */
export function createOvercast(scene: THREE.Scene, renderer: THREE.WebGLRenderer): Environment {
  const W = 1024, H = 512;
  const data = new Float32Array(W * H * 4);
  const perm = Array.from({ length: 4096 }, (_, i) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); });
  const noise = (x: number, y: number, px: number) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const at = (a: number, b: number) => perm[(((((a % px) + px) % px) * 57 + b * 131) % 4096 + 4096) % 4096]!;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return (at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx) * (1 - sy) + (at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx) * sy;
  };
  const sunDir = new THREE.Vector3(0.86, 0.3, -0.42).normalize();
  const c = new THREE.Color(), horizon = new THREE.Color(0xd5d8d4), zenith = new THREE.Color(0x9aa7b0), light = new THREE.Color(0xffe9cf);
  for (let y = 0; y < H; y++) {
    const lat = ((y + 0.5) / H - 0.5) * Math.PI, up = Math.max(0, Math.sin(lat));
    for (let x = 0; x < W; x++) {
      const lon = ((x + 0.5) / W - 0.5) * Math.PI * 2;
      const d = [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)] as const;
      // bande di nuvole schiacciate verso l'orizzonte; il periodo intero evita la cucitura
      let n = 0, a = 0.5, f = 8;
      const v = Math.log(up + 0.12) * 1.6;
      for (let o = 0; o < 5; o++) { n += a * noise(((x / W) * f), v * f * 0.5 + o * 9, f); a *= 0.52; f *= 2; }
      const t = Math.max(0, Math.min(1, (n - 0.3) / 0.42));
      const cloud = 1 + (t * t * (3 - 2 * t) - 0.5) * 0.42 * Math.min(1, 0.25 + up * 3);
      const s = Math.max(0, d[0] * sunDir.x + d[1] * sunDir.y + d[2] * sunDir.z);
      c.lerpColors(horizon, zenith, Math.pow(up, 0.55)).multiplyScalar(cloud);
      const glow = 0.55 * Math.pow(s, 14) + 0.2 * Math.pow(s, 4);
      const i = (y * W + x) * 4;
      data[i] = c.r + light.r * glow;
      data[i + 1] = c.g + light.g * glow;
      data[i + 2] = c.b + light.b * glow;
      data[i + 3] = 1;
    }
  }
  const sky = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  sky.magFilter = sky.minFilter = THREE.LinearFilter;
  sky.wrapS = THREE.RepeatWrapping;
  sky.needsUpdate = true;
  scene.background = sky;
  scene.backgroundIntensity = 1.02;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(sky).texture;
  scene.environmentIntensity = 1.0;
  pmrem.dispose();
  scene.fog = new THREE.FogExp2(horizon.clone().multiplyScalar(1.08), 0.0021);

  const sun = new THREE.DirectionalLight(0xffe2c2, 2.7);
  sun.castShadow = true;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  sun.shadow.intensity = 0.72; // ombre morbide, il sole è velato
  scene.add(sun, sun.target);
  const lightDir = new THREE.Vector3(0.74, 0.55, -0.38).normalize();
  let extent = 50;
  const setShadowQuality = (size: number, ext: number) => {
    extent = ext;
    sun.shadow.mapSize.set(size, size);
    const cam = sun.shadow.camera;
    Object.assign(cam, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 320 });
    cam.updateProjectionMatrix();
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  };
  setShadowQuality(2048, 50);
  return {
    sun, sunDir, setShadowQuality,
    update(center) {
      const texel = (extent * 2) / sun.shadow.mapSize.x;
      sun.target.position.set(Math.round(center.x / texel) * texel, center.y, Math.round(center.z / texel) * texel);
      sun.position.copy(sun.target.position).addScaledVector(lightDir, 150);
    },
  };
}
