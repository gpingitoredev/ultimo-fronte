/**
 * Il muro della zona: un cilindro trasparente, una cortina di fumo rossastro che scorre
 * verso l'alto. Si vede da dentro e da fuori; più intenso vicino al suolo.
 */
import * as THREE from 'three';
import type { Circle } from '@uf/shared';

const vert = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const frag = /* glsl */ `
  uniform float uTime;
  uniform float uRadius;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying vec3 vWorld;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  void main() {
    // coordinate lungo il bordo in metri: il disegno non si stira quando il cerchio cambia
    float along = vUv.x * 6.2832 * uRadius;
    float h = vWorld.y;
    float n = noise(vec2(along * 0.08, h * 0.12 - uTime * 0.35)) * 0.6 + noise(vec2(along * 0.25, h * 0.3 - uTime * 0.8)) * 0.4;
    float fade = smoothstep(70.0, 0.0, h) * 0.75 + 0.1;
    float bands = 0.5 + 0.5 * sin(h * 0.6 - uTime * 2.0);
    float a = (0.22 + 0.35 * n + 0.08 * bands) * fade;
    gl_FragColor = vec4(uColor * (0.8 + 0.5 * n), a);
  }
`;

export class ZoneView {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.CylinderGeometry(1, 1, 140, 96, 1, true);
    geo.translate(0, 50, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: { uTime: { value: 0 }, uRadius: { value: 80 }, uColor: { value: new THREE.Color(0xd8583a) } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  update(dt: number, c: Circle | null): void {
    this.mesh.visible = !!c && c.r > 0.5;
    if (!c) return;
    this.mat.uniforms.uTime!.value += dt;
    this.mat.uniforms.uRadius!.value = c.r;
    this.mesh.position.set(c.x, -10, c.z);
    this.mesh.scale.set(c.r, 1, c.r);
  }
}
