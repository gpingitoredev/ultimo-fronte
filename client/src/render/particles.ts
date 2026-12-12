/**
 * Fumo delle rovine (sprite istanziati rivolti verso la telecamera)
 * e polvere sospesa nell'aria attorno al giocatore.
 */
import * as THREE from 'three';
import type { SmokeSource, Vec3 } from '@uf/shared';

/** Texture di uno "sbuffo": cerchio sfumato con un po' di rumore. */
function puffTexture(): THREE.Texture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = (x - s / 2) / (s / 2);
      const dy = (y - s / 2) / (s / 2);
      const d = Math.sqrt(dx * dx + dy * dy);
      const n = 0.75 + 0.25 * Math.sin(x * 0.31 + Math.sin(y * 0.17) * 3) * Math.cos(y * 0.23 + x * 0.05);
      const a = Math.max(0, 1 - d) ** 1.6 * n;
      const i = (y * s + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SMOKE_VERT = /* glsl */ `
  attribute vec3 aOffset;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aRot;
  attribute float aHeat;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vHeat;
  varying float vFogDepth;
  void main() {
    vUv = uv;
    vAlpha = aAlpha;
    vHeat = aHeat;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float c = cos(aRot), s = sin(aRot);
    vec2 p = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * aSize;
    vec3 world = aOffset + right * p.x + up * p.y;
    vec4 mv = viewMatrix * vec4(world, 1.0);
    vFogDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;

const SMOKE_FRAG = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 dark;
  uniform vec3 light;
  uniform vec3 fogColor;
  uniform float fogDensity;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vHeat;
  varying float vFogDepth;
  void main() {
    vec4 t = texture2D(map, vUv);
    // in basso più scuro e caldo (brace), in alto più chiaro
    vec3 col = mix(dark, light, clamp(vUv.y * 0.6 + (1.0 - vHeat) * 0.5, 0.0, 1.0));
    float ember = max(vHeat, 0.0);
    col += vec3(0.35, 0.12, 0.02) * ember * ember;
    float fog = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    col = mix(col, fogColor, fog);
    gl_FragColor = vec4(col, t.a * vAlpha);
  }`;

interface Source {
  pos: Vec3;
  phase: number;
  strength: number;
  grass: boolean;
}

export class Particles {
  readonly group = new THREE.Group();
  private smoke?: THREE.InstancedMesh;
  private attrs?: Record<'aOffset' | 'aSize' | 'aAlpha' | 'aRot' | 'aHeat', THREE.InstancedBufferAttribute>;
  private sources: Source[] = [];
  private perSource = 0;
  private dust?: THREE.Points;
  private dustBase?: Float32Array;
  private readonly tex = puffTexture();
  private time = 0;

  constructor(
    private readonly scene: THREE.Scene,
    smokeSources: SmokeSource[],
  ) {
    this.sources = smokeSources.map((p, i) => ({ pos: p, phase: i * 1.37, strength: 0.7 + ((i * 7) % 5) * 0.12, grass: p.kind === 'grass' }));
    scene.add(this.group);
  }

  /** (Ri)crea i sistemi secondo il preset. */
  configure(smokePerSource: number, dustCount: number): void {
    this.group.clear();
    this.perSource = smokePerSource;
    const n = this.sources.length * smokePerSource;
    if (n > 0) {
      const plane = new THREE.PlaneGeometry(1, 1);
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = plane.index;
      geo.setAttribute('position', plane.getAttribute('position'));
      geo.setAttribute('uv', plane.getAttribute('uv'));
      const mk = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
      this.attrs = { aOffset: mk(3), aSize: mk(1), aAlpha: mk(1), aRot: mk(1), aHeat: mk(1) };
      for (const [k, a] of Object.entries(this.attrs)) geo.setAttribute(k, a);
      geo.instanceCount = n;
      const fog = this.scene.fog as THREE.FogExp2 | null;
      const mat = new THREE.ShaderMaterial({
        vertexShader: SMOKE_VERT,
        fragmentShader: SMOKE_FRAG,
        uniforms: {
          map: { value: this.tex },
          dark: { value: new THREE.Color(0x3a332d) },
          light: { value: new THREE.Color(0x9a8f84) },
          fogColor: { value: fog?.color ?? new THREE.Color(0xcccccc) },
          fogDensity: { value: fog?.density ?? 0 },
        },
        transparent: true,
        depthWrite: false,
      });
      this.smoke = new THREE.InstancedMesh(geo, mat, n);
      this.smoke.frustumCulled = false;
      this.group.add(this.smoke);
    } else {
      this.smoke = undefined;
    }

    if (dustCount > 0) {
      const pos = new Float32Array(dustCount * 3);
      for (let i = 0; i < dustCount; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 40;
        pos[i * 3 + 1] = Math.random() * 10;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 40;
      }
      this.dustBase = pos.slice();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      this.dust = new THREE.Points(
        g,
        new THREE.PointsMaterial({ color: 0xffe2b0, size: 0.035, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      this.dust.frustumCulled = false;
      this.group.add(this.dust);
    } else {
      this.dust = undefined;
    }
  }

  update(dt: number, camPos: THREE.Vector3): void {
    this.time += dt;
    const t = this.time;
    if (this.smoke && this.attrs) {
      const { aOffset, aSize, aAlpha, aRot, aHeat } = this.attrs;
      const life = 9;
      let k = 0;
      for (const s of this.sources) {
        for (let i = 0; i < this.perSource; i++, k++) {
          const age = ((t + s.phase + (i / this.perSource) * life) % life) / life; // 0..1
          if (s.grass) {
            // erba bagnata che brucia: fumo chiaro, basso, che striscia sul pendio verso est
            aOffset.setXYZ(k, s.pos.x + age * 26 + Math.sin(t * 0.21 + i * 2.1) * 3, s.pos.y + 2 + age * 14, s.pos.z + Math.cos(t * 0.17 + i * 1.3) * 4 + age * 5);
            aSize.setX(k, 8 + age * 20);
            aAlpha.setX(k, Math.min(1, age * 5) * (1 - age) * 0.95);
            aRot.setX(k, i * 2.4 + t * 0.05 * (i % 2 ? 1 : -1));
            aHeat.setX(k, -1.4);
            continue;
          }
          const h = age * 14 * s.strength;
          // il vento piega il pennacchio verso est
          const wx = age * age * 9 + Math.sin(t * 0.3 + i) * 0.4 * age;
          const wz = age * 2.5 + Math.cos(t * 0.25 + i * 1.7) * 0.4 * age;
          aOffset.setXYZ(k, s.pos.x + wx, s.pos.y + h, s.pos.z + wz);
          aSize.setX(k, (1.2 + age * 6) * s.strength);
          aAlpha.setX(k, Math.min(1, age * 6) * (1 - age) * 0.55);
          aRot.setX(k, i * 2.4 + t * 0.15 * (i % 2 ? 1 : -1));
          aHeat.setX(k, Math.max(0, 1 - age * 4));
        }
      }
      for (const a of Object.values(this.attrs)) a.needsUpdate = true;
    }
    if (this.dust && this.dustBase) {
      const p = this.dust.geometry.getAttribute('position') as THREE.BufferAttribute;
      const n = p.count;
      for (let i = 0; i < n; i++) {
        const bx = this.dustBase[i * 3]! + Math.sin(t * 0.2 + i) * 0.6 + t * 0.15;
        const by = this.dustBase[i * 3 + 1]! + Math.sin(t * 0.13 + i * 0.7) * 0.4;
        const bz = this.dustBase[i * 3 + 2]! + Math.cos(t * 0.17 + i) * 0.6;
        // la polvere "avvolge" il giocatore: coordinate ripiegate in un cubo di 40 m
        const wrap = (v: number, c: number, size: number) => {
          const lo = c - size / 2;
          return lo + ((((v - lo) % size) + size) % size);
        };
        p.setXYZ(i, wrap(bx, camPos.x, 40), camPos.y - 2 + ((by % 10) + 10) % 10, wrap(bz, camPos.z, 40));
      }
      p.needsUpdate = true;
    }
  }
}
