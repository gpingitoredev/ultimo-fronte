/**
 * Effetti di post-produzione e preset grafici (basso / medio / alto).
 *   occlusione ambientale (GTAO) → bagliore (bloom) → tone mapping → correzione colore calda + vignettatura
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

export type GraphicsPreset = 'basso' | 'medio' | 'alto';

export interface PresetSpec {
  pixelRatio: number;
  shadowMap: number;
  shadowExtent: number;
  ao: boolean;
  /** risoluzione dell'occlusione ambientale rispetto allo schermo */
  aoScale: number;
  bloom: boolean;
  msaa: number;
  /** particelle di fumo per sorgente */
  smoke: number;
  /** granelli di polvere nell'aria */
  dust: number;
}

export function presetSpec(p: GraphicsPreset): PresetSpec {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  switch (p) {
    case 'basso':
      return { pixelRatio: Math.min(dpr, 0.75), shadowMap: 1024, shadowExtent: 35, ao: false, aoScale: 0, bloom: false, msaa: 0, smoke: 8, dust: 0 };
    case 'medio':
      return { pixelRatio: Math.min(dpr, 1), shadowMap: 2048, shadowExtent: 50, ao: true, aoScale: 0.5, bloom: true, msaa: 4, smoke: 16, dust: 250 };
    case 'alto':
      return { pixelRatio: Math.min(dpr, 1.5), shadowMap: 4096, shadowExtent: 70, ao: true, aoScale: 1, bloom: true, msaa: 4, smoke: 26, dust: 500 };
  }
}

/** Correzione colore "tardo pomeriggio": ombre calde, contrasto morbido, vignettatura. */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    warmth: { value: 0.06 },
    contrast: { value: 1.12 },
    saturation: { value: 1.0 },
    vignette: { value: 0.28 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float warmth, contrast, saturation, vignette;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(l), col, saturation);
      col += vec3(warmth, warmth * 0.45, -warmth * 0.6) * (1.0 - l);   // ombre calde
      col = (col - 0.5) * contrast + 0.5;
      vec2 d = vUv - 0.5;
      col *= 1.0 - vignette * dot(d, d) * 2.2;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }`,
};

export class PostFX {
  composer!: EffectComposer;
  /** passaggio di occlusione ambientale (se attivo nel preset) */
  ao?: GTAOPass;
  spec!: PresetSpec;

  /** scena disegnata sopra il mondo (arma in prima persona, oppure soldato della lobby) */
  overlay: { scene: THREE.Scene; camera: THREE.Camera } | null = null;
  private overlayPass: RenderPass | null = null;

  /** Cambia la scena sovrapposta senza ricreare gli effetti. */
  setOverlay(scene: THREE.Scene, camera: THREE.Camera): void {
    this.overlay = { scene, camera };
    if (this.overlayPass) {
      this.overlayPass.scene = scene;
      this.overlayPass.camera = camera;
    }
  }

  /** correzione colore diversa da quella di Ultimo Fronte (es. più vivace) */
  grade: Partial<Record<'warmth' | 'contrast' | 'saturation' | 'vignette', number>> = {};
  /** luminosità oltre la quale parte il bagliore */
  glowFrom = 0.98;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
  ) {}

  apply(preset: GraphicsPreset): PresetSpec {
    const spec = presetSpec(preset);
    this.spec = spec;
    const r = this.renderer;
    r.setPixelRatio(spec.pixelRatio);
    r.setSize(window.innerWidth, window.innerHeight, false);
    this.composer?.dispose();

    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: spec.msaa });
    const composer = new EffectComposer(r, target);
    composer.setPixelRatio(spec.pixelRatio);
    composer.setSize(window.innerWidth, window.innerHeight);
    composer.addPass(new RenderPass(this.scene, this.camera));
    this.ao = undefined;
    if (spec.ao) {
      const ao = new GTAOPass(this.scene, this.camera, size.x, size.y);
      // calcola l'occlusione a risoluzione ridotta (molto più leggera), poi la applica a tutto schermo
      const baseSetSize = ao.setSize.bind(ao);
      ao.setSize = (w: number, h: number) => baseSetSize(Math.round(w * spec.aoScale), Math.round(h * spec.aoScale));
      ao.blendIntensity = 0.85;
      ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.5, scale: 1.0, samples: spec.aoScale < 1 ? 8 : 12 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      composer.addPass(ao);
      this.ao = ao;
    }
    if (this.overlay) {
      // l'arma: stesso buffer, profondità azzerata, così non entra mai nei muri
      const vm = new RenderPass(this.overlay.scene, this.overlay.camera);
      vm.clear = false;
      vm.clearDepth = true;
      composer.addPass(vm);
      this.overlayPass = vm;
    }
    if (spec.bloom) composer.addPass(new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.16, 0.45, this.glowFrom));
    composer.addPass(new OutputPass());
    const grade = new ShaderPass(GradeShader);
    for (const [k, v] of Object.entries(this.grade)) grade.uniforms[k]!.value = v;
    composer.addPass(grade);
    this.composer = composer;
    return spec;
  }

  resize(): void {
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.composer.setSize(window.innerWidth, window.innerHeight);
  }

  render(): void {
    this.composer.render();
  }
}
