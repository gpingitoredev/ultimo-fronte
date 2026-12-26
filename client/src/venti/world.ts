/**
 * Il mondo di Quattroventi: cielo, mare di nuvole, isola, lava, acqua, soffi, raccolte e burrasca.
 *
 * Le forme arrivano da Blender (pezzi.glb) e da `islandMesh()` in shared; qui ci sono luce, movimento
 * e tutto ciò che si anima. Niente immagini: solo colori per vertice e piccoli shader.
 */
import * as THREE from 'three';
import { WIND_CENTER, islandMesh, windAt, type ArenaDef, type MapDef, type Wind } from '@uf/shared';
import type { Environment } from '../render/environment';
import { instancePlacements, loadKit } from '../render/borgo';
import { WIND_COLOR } from './palette';

const NOISE = /* glsl */ `
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }`;
const FOG = 0xa9d3ee;

/** Cielo, sole con le ombre che seguono chi gioca, nebbia leggera color orizzonte. */
export function createSky(scene: THREE.Scene, renderer: THREE.WebGLRenderer): Environment {
  const sunDir = new THREE.Vector3(-0.55, 0.62, 0.5).normalize();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1400, 40, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sun: { value: sunDir }, low: { value: new THREE.Color(0xbfe3f5) }, mid: { value: new THREE.Color(0x4ea6e6) }, top: { value: new THREE.Color(0x1d5fc0) }, deep: { value: new THREE.Color(0x7fb6dc) } },
      vertexShader: 'varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform vec3 sun, low, mid, top, deep; varying vec3 d;
        ${NOISE}
        void main() {
          vec3 n = normalize(d);
          vec3 c = mix(low, mid, smoothstep(0.0, 0.3, n.y));
          c = mix(c, top, smoothstep(0.25, 0.95, n.y));
          c = mix(c, deep, smoothstep(0.02, -0.5, n.y));
          // cirri disegnati a fasce, come pennellate
          if (n.y > 0.03) {
            vec2 p = n.xz / (n.y + 0.25);
            float k = smoothstep(0.52, 0.72, fbm(p * vec2(1.4, 3.2) + 3.0)) * smoothstep(0.03, 0.2, n.y);
            c = mix(c, vec3(1.0), k * 0.55);
          }
          float s = max(dot(n, sun), 0.0);
          c += vec3(1.0, 0.85, 0.55) * (pow(s, 420.0) * 6.0 + pow(s, 24.0) * 0.22);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  dome.frustumCulled = false;
  scene.add(dome);
  // la luce diffusa viene dal cielo stesso
  const bake = new THREE.Scene();
  bake.add(dome.clone());
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(bake, 0, 1, 3000).texture;
  scene.environmentIntensity = 1.15;
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xdcecff, 0xd8b898, 1.9));
  scene.fog = new THREE.FogExp2(FOG, 0.0021);

  const sun = new THREE.DirectionalLight(0xffeccb, 2.7);
  sun.castShadow = true;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);
  let extent = 50;
  return {
    sun, sunDir,
    update(c) {
      // a scatti interi: le ombre non tremano mentre ci si muove
      const g = extent / 32, x = Math.round(c.x / g) * g, z = Math.round(c.z / g) * g;
      sun.target.position.set(x, 2, z);
      sun.position.copy(sun.target.position).addScaledVector(sunDir, 90);
      dome.position.copy(c);
    },
    setShadowQuality(size, ext) {
      extent = ext;
      const cam = sun.shadow.camera;
      Object.assign(cam, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 190 });
      cam.updateProjectionMatrix();
      if (sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
    },
  };
}

/** Materiale con un piccolo shader che conosce il tempo e la posizione nel mondo. */
function flowing(time: { value: number }, body: string, opts: Partial<THREE.ShaderMaterialParameters> = {}, uniforms: Record<string, THREE.IUniform> = {}, declare = ''): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    ...opts,
    uniforms: { t: time, ...uniforms },
    vertexShader: `varying vec3 w; varying vec2 u; varying vec3 tint;
      void main() { u = uv; vec4 p = vec4(position, 1.0); tint = vec3(1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        #ifdef USE_INSTANCING_COLOR
          tint = instanceColor;
        #endif
        p = modelMatrix * p; w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `uniform float t; ${declare} varying vec3 w; varying vec2 u; varying vec3 tint; ${NOISE}
      void main() { ${body}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Disco o striscia con le estremità tonde, disteso in piano. */
function pool(a: { x: number; z: number }, b: { x: number; z: number }, r: number, y: number): THREE.BufferGeometry {
  const ang = Math.atan2(b.z - a.z, b.x - a.x), s = new THREE.Shape(), N = 24;
  for (let i = 0; i <= N; i++) { const k = ang - Math.PI / 2 + (Math.PI * i) / N; s.lineTo(b.x + Math.cos(k) * r, -(b.z + Math.sin(k) * r)); }
  for (let i = 0; i <= N; i++) { const k = ang + Math.PI / 2 + (Math.PI * i) / N; s.lineTo(a.x + Math.cos(k) * r, -(a.z + Math.sin(k) * r)); }
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, y, 0);
}

/** Foglie, bambù e palme si piegano al vento: più in alto è il punto, più si muove. */
function sway(m: THREE.Material, time: { value: number }, amount: number): THREE.Material {
  const c = m.clone();
  c.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = `uniform float uTime;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.27;
        float bend = position.y * position.y * ${amount.toFixed(4)};
        transformed.x += (sin(uTime * 1.7 + ph) + 0.4 * sin(uTime * 4.1 + ph * 2.0)) * bend;
        transformed.z += cos(uTime * 1.3 + ph) * bend * 0.7;
      #endif`);
  };
  c.customProgramCacheKey = () => `sway${amount}`;
  return c;
}
const SWAY: Record<string, number> = { bambu: 0.006, palma: 0.004, felce: 0.08, fiorone: 0.05, abete: 0.0025 };
const NO_SHADOW: ReadonlySet<string> = new Set(['felce', 'soffio', 'isolotto_n', 'isolotto_e', 'isolotto_s', 'isolotto_o']);

export class VentiWorld {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private vane: THREE.Object3D | null = null;
  private vaneYaw = 0;
  private readonly rings: THREE.InstancedMesh;
  private readonly pickups: { g: THREE.Group; kind: string }[] = [];
  private readonly beam: THREE.Mesh;
  private readonly beamColor = { value: new THREE.Color() };
  private readonly beamOpacity = { value: 0 };
  private readonly motes: Motes;
  private readonly m4 = new THREE.Matrix4();

  constructor(private readonly map: MapDef & { arena: ArenaDef }) {
    const a = map.arena;
    // --- isola
    const im = islandMesh(), geo = new THREE.BufferGeometry(), col = new THREE.Color();
    for (let i = 0; i < im.color.length; i += 3) {
      col.setRGB(im.color[i]!, im.color[i + 1]!, im.color[i + 2]!, THREE.SRGBColorSpace);
      im.color[i] = col.r; im.color[i + 1] = col.g; im.color[i + 2] = col.b;
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(im.position, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(im.color, 3));
    geo.computeVertexNormals();
    const land = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    land.name = 'isola';
    land.castShadow = land.receiveShadow = true;
    this.group.add(land);

    // --- lava, stagno, lago gelato
    const lava = flowing(this.time, /* glsl */ `
      vec2 p = w.xz * 0.55; float n = fbm(p + vec2(t * 0.07, -t * 0.05) + fbm(p * 1.7 - t * 0.06) * 1.6);
      float crust = smoothstep(0.42, 0.56, n), vein = 1.0 - smoothstep(0.0, 0.07, abs(n - 0.47));
      vec3 c = mix(vec3(1.05, 0.26, 0.012), vec3(0.42, 0.035, 0.008), crust) + vec3(0.75, 0.5, 0.05) * vein * (0.7 + 0.3 * sin(t * 1.4 + w.x));
      gl_FragColor = vec4(c, 1.0);`);
    for (const l of a.lava) this.group.add(new THREE.Mesh(pool(l.a, l.b, l.r + 0.9, l.y), lava));
    const water = flowing(this.time, /* glsl */ `
      float n = fbm(w.xz * 0.8 + t * 0.12) + fbm(w.zx * 1.1 - t * 0.1);
      vec3 c = mix(vec3(0.03, 0.42, 0.42), vec3(0.12, 0.72, 0.62), n * 0.6);
      c += vec3(0.9) * smoothstep(1.16, 1.22, n + 0.12 * vn(w.xz * 3.0));
      gl_FragColor = vec4(c, 0.86);`, { transparent: true });
    for (const p of a.water) this.group.add(new THREE.Mesh(pool(p, p, p.r, p.y), water));
    const ice = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2).scale(7.9, 1, 4.9), new THREE.MeshStandardMaterial({ color: 0xa6e2f5, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.72 }));
    ice.position.set(0, 0.78, -21.5);
    ice.receiveShadow = true;
    this.group.add(ice);

    // --- soffi: colonna d'aria che sale e anelli che partono
    const column = flowing(this.time, /* glsl */ `
      float s = smoothstep(0.35, 0.9, vn(vec2(u.x * 14.0, u.y * 2.2 - t * 2.6))) * (1.0 - u.y) * smoothstep(0.0, 0.08, u.y);
      // da vicino si dirada: chi ci passa dentro deve vedere dove va
      gl_FragColor = vec4(tint * 1.25, s * 0.55 * smoothstep(1.5, 7.0, distance(w, cameraPosition)));`, { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending });
    const cols = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.35, 0.95, 3.4, 20, 1, true).translate(0, 1.75, 0), column, a.jets.length);
    this.rings = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.035, 5, 28).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false }), a.jets.length * 3);
    a.jets.forEach((j, i) => {
      // il colore dice dove porta: la torre è bianca, i venti hanno il loro
      const T = (2 * j.vel.y) / 24, to = windAt(j.pos.x + j.vel.x * T * 0.8, j.pos.z + j.vel.z * T * 0.8);
      col.set(to ? WIND_COLOR[to] : 0xffffff);
      cols.setMatrixAt(i, this.m4.makeTranslation(j.pos.x, j.pos.y, j.pos.z));
      cols.setColorAt(i, col);
      for (let k = 0; k < 3; k++) this.rings.setColorAt(i * 3 + k, col);
    });
    cols.frustumCulled = this.rings.frustumCulled = false;
    this.group.add(cols, this.rings);

    // --- raccolte
    for (const p of a.pickups) {
      const g = p.kind === 'vita' ? cross() : bomb();
      g.position.set(p.pos.x, p.pos.y + 0.75, p.pos.z);
      this.group.add(g);
      this.pickups.push({ g, kind: p.kind });
    }

    // --- faro della burrasca
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(9, 11, 90, 40, 1, true).translate(0, 45, 0),
      flowing(this.time, /* glsl */ `
        float s = vn(vec2(u.x * 26.0 + t * 0.9, u.y * 5.0 - t * 0.7)) * 0.6 + 0.4 * vn(vec2(u.x * 9.0 - t * 0.5, u.y * 9.0));
        gl_FragColor = vec4(cc * 1.3, smoothstep(0.35, 0.85, s) * (1.0 - u.y) * 0.62 * op);`,
        { transparent: true, depthWrite: false, side: THREE.DoubleSide }, { cc: this.beamColor, op: this.beamOpacity }, 'uniform vec3 cc; uniform float op;'),
    );
    this.beam.visible = false;
    this.group.add(this.beam);

    this.group.add(cloudSea(this.time));
    this.motes = new Motes(this.time);
    this.group.add(this.motes.points);
  }

  /** Carica i pezzi modellati in Blender e li dispone. */
  async load(renderer: THREE.WebGLRenderer): Promise<void> {
    const kit = await loadKit('/models/quattroventi/pezzi.glb', renderer.capabilities.getMaxAnisotropy());
    for (const [name, parts] of kit) for (const p of parts) {
      const m = p.material as THREE.MeshStandardMaterial;
      if (m.name === 'colore') m.roughness = 0.88;
      else m.emissiveIntensity = Math.min(m.emissiveIntensity, 2.2);
      if (SWAY[name] && m.name === 'colore') p.material = sway(m, this.time, SWAY[name]);
    }
    instancePlacements(this.group, kit, this.map.placements!, NO_SHADOW);
    const t = this.map.arena.top;
    const vane = new THREE.Group();
    for (const p of kit.get('segnavento') ?? []) {
      const m = new THREE.Mesh(p.geometry, p.material);
      m.castShadow = true;
      vane.add(m);
    }
    vane.position.set(t.x, t.y, t.z);
    this.group.add(vane);
    this.vane = vane;
  }

  update(dt: number, eye: THREE.Vector3, storm: Wind | null, next: Wind | null, gone: readonly number[]): void {
    const t = (this.time.value += dt);
    // anelli che salgono dai soffi
    this.map.arena.jets.forEach((j, i) => {
      for (let k = 0; k < 3; k++) {
        const f = (t * 0.75 + k / 3 + i * 0.13) % 1, s = 0.55 + f * 0.85, thin = 1 - f;
        this.m4.makeScale(s, Math.max(0.02, thin), s).setPosition(j.pos.x, j.pos.y + 0.12 + f * f * 3.4, j.pos.z);
        this.rings.setMatrixAt(i * 3 + k, this.m4);
      }
    });
    this.rings.instanceMatrix.needsUpdate = true;
    this.pickups.forEach((p, i) => {
      p.g.visible = !((gone[i] ?? 0) > 0);
      p.g.rotation.y = t * 1.6 + i;
      p.g.position.y = this.map.arena.pickups[i]!.pos.y + 0.8 + Math.sin(t * 2.2 + i) * 0.1;
    });
    // il segnavento punta verso la burrasca (o verso quella che arriva)
    const w = storm ?? next;
    if (this.vane) {
      const c = w ? WIND_CENTER[w] : { x: 0, z: -1 };
      const want = Math.atan2(-c.z, c.x) + Math.sin(t * (storm ? 7 : 2)) * (storm ? 0.09 : 0.2);
      let d = (want - this.vaneYaw) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      this.vane.rotation.y = this.vaneYaw += d * (1 - Math.exp(-dt * 2.2));
    }
    this.beamOpacity.value += ((storm ? 1 : 0) - this.beamOpacity.value) * (1 - Math.exp(-dt * 1.8));
    if (storm) {
      this.beam.position.set(WIND_CENTER[storm].x, 0, WIND_CENTER[storm].z);
      this.beamColor.value.set(WIND_COLOR[storm]);
    }
    this.beam.visible = this.beamOpacity.value > 0.02;
    this.motes.update(dt, eye, storm);
  }
}

function cross(): THREE.Group {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x3fd46a, emissive: 0x1fae48, emissiveIntensity: 0.9, roughness: 0.4 });
  for (const s of [[0.62, 0.2, 0.2], [0.2, 0.62, 0.2]] as const) g.add(new THREE.Mesh(new THREE.BoxGeometry(...s), m));
  return g;
}
function bomb(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 1), new THREE.MeshStandardMaterial({ color: 0x2c3350, roughness: 0.5, flatShading: true })));
  const o = new THREE.MeshStandardMaterial({ color: 0xffa02e, emissive: 0xff7a10, emissiveIntensity: 0.9 });
  g.add(new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.035, 5, 18).rotateX(Math.PI / 2), o), new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.14, 8).translate(0, 0.27, 0), o));
  return g;
}

/** Mare di nuvole sotto l'isola, e qualche nuvola attorno: sfere sfaccettate, una sola chiamata di disegno. */
function cloudSea(time: { value: number }): THREE.InstancedMesh {
  const N = 460, m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, emissive: 0x9cc7ea, emissiveIntensity: 0.35 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = `uniform float uTime;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.y += sin(uTime * 0.25 + instanceMatrix[3].x * 0.05 + instanceMatrix[3].z * 0.04) * 0.12;`);
  };
  const inst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), m, N), o = new THREE.Object3D();
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N; i++) {
    const sea = i < 340, a = rnd() * Math.PI * 2;
    if (sea) {
      const d = 14 + Math.sqrt(rnd()) * 330, r = 9 + rnd() * 17 + d * 0.05;
      o.position.set(Math.cos(a) * d, -58 - rnd() * 8 + d * 0.035, Math.sin(a) * d);
      o.scale.set(r * 1.35, r * 0.5, r * 1.2);
    } else {
      // gruppetti: ogni nuvola è fatta di sei sfere vicine
      const c = Math.floor((i - 340) / 6), k = (i - 340) % 6, ca = c * 0.71 * Math.PI, cd = 105 + ((c * 37) % 120), cy = -16 + ((c * 23) % 62), r = 4 + rnd() * 6;
      o.position.set(Math.cos(ca) * cd + (k - 2.5) * 5.2 * Math.sin(ca), cy + rnd() * 2, Math.sin(ca) * cd - (k - 2.5) * 5.2 * Math.cos(ca));
      o.scale.set(r * 1.2, r * 0.62, r * 1.1);
    }
    o.rotation.y = rnd() * 6;
    o.updateMatrix();
    inst.setMatrixAt(i, o.matrix);
  }
  inst.name = 'nuvole';
  inst.frustumCulled = false;
  return inst;
}

/**
 * Quello che il vento porta: neve, sabbia, foglie, scintille. Sempre nello stesso cubo d'aria attorno
 * a chi guarda; colore e direzione cambiano con il territorio, quantità e velocità con la burrasca.
 */
class Motes {
  readonly points: THREE.Points;
  private readonly N = 900;
  private readonly off = { value: new THREE.Vector3() };
  private readonly color = { value: new THREE.Color(0xffffff) };
  private readonly size = { value: 0.05 };
  private readonly amount = { value: 0.2 };
  private readonly eye = { value: new THREE.Vector3() };
  private readonly vel = new THREE.Vector3();

  constructor(time: { value: number }) {
    const g = new THREE.BufferGeometry(), p = new Float32Array(this.N * 3), k = new Float32Array(this.N);
    for (let i = 0; i < this.N; i++) { for (let a = 0; a < 3; a++) p[i * 3 + a] = Math.random(); k[i] = Math.random(); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('k', new THREE.BufferAttribute(k, 1));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { t: time, off: this.off, cc: this.color, sz: this.size, amount: this.amount, eye: this.eye, px: { value: 900 } },
      vertexShader: /* glsl */ `attribute float k; uniform vec3 off, eye; uniform float t, sz, amount, px; varying float a;
        void main() {
          vec3 box = vec3(34.0, 20.0, 34.0);
          vec3 p = mod(position * box + off * (0.7 + k * 0.6) + vec3(sin(t * 1.3 + k * 40.0), sin(t * 0.9 + k * 70.0), cos(t * 1.1 + k * 55.0)) * 0.6 - eye, box) - box * 0.5 + eye;
          vec4 v = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v;
          a = step(k, amount) * smoothstep(17.0, 11.0, -v.z) * smoothstep(0.6, 1.6, -v.z);
          gl_PointSize = a > 0.0 ? clamp(sz * (0.6 + k * 0.9) * px / max(0.5, -v.z), 1.0, 26.0) : 0.0;
        }`,
      fragmentShader: `uniform vec3 cc; varying float a; void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(cc, a * smoothstep(0.5, 0.25, d) * 0.85);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    this.points.frustumCulled = false;
  }

  update(dt: number, eye: THREE.Vector3, storm: Wind | null): void {
    const w = windAt(eye.x, eye.z), blow = storm !== null && w === storm, k = 1 - Math.exp(-dt * 1.6);
    const base: Record<Wind, [number, number, number, number, number]> = {
      // colore, grandezza, velocità x, y, z
      tramontana: [0xffffff, 0.055, 1.2, -1.6, 0.8], scirocco: [0xf3cf95, 0.04, 2.6, 0.1, -1.4], ponente: [0x9bd85a, 0.075, 0.9, -0.7, 0.5], levante: [0xff8a2e, 0.045, 0.4, 1.9, 0.3],
    };
    const [c, size, x, y, z] = w ? base[w] : ([0xfff3d6, 0.035, 0.8, 0.1, 0.4] as const), g = blow ? 5.5 : 1;
    this.vel.lerp(new THREE.Vector3(x * g, y * (blow ? 1.8 : 1), z * g), k);
    this.off.value.addScaledVector(this.vel, dt);
    this.color.value.lerp(new THREE.Color(c), k);
    this.size.value += (size * (blow ? 1.25 : 1) - this.size.value) * k;
    this.amount.value += ((blow ? 1 : w ? 0.42 : 0.16) - this.amount.value) * k;
    this.eye.value.copy(eye);
  }
}
