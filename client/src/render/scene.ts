/**
 * Scena 3D: renderer, luce di tardo pomeriggio, cielo, nebbia e mesh della mappa.
 * Solo grafica: le collisioni stanno in @uf/shared.
 */
import * as THREE from 'three';
import type { BoxDef, MapDef } from '@uf/shared';

export function createRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // in Three r18x le ombre PCF sono già morbide
  return renderer;
}

const FOG_COLOR = new THREE.Color(0xd9c2a0);

export function createScene(): THREE.Scene {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG_COLOR, 45, 170);

  // Luce ambiente: cielo azzurro-caldo sopra, terra bruciata sotto.
  scene.add(new THREE.HemisphereLight(0xc4d6e8, 0x8a6a4a, 0.9));

  // Sole basso di tardo pomeriggio.
  const sun = new THREE.DirectionalLight(0xffcf96, 2.6);
  sun.position.set(-40, 28, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -55;
  sc.right = 55;
  sc.top = 55;
  sc.bottom = -55;
  sc.near = 1;
  sc.far = 150;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  scene.add(createSky());
  return scene;
}

/** Cielo a gradiente (sarà sostituito da un HDRI nella tappa 3). */
function createSky(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(400, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x6f93b8) },
      horizon: { value: new THREE.Color(0xf0c890) },
      bottom: { value: FOG_COLOR.clone() },
      sunDir: { value: new THREE.Vector3(-40, 28, 25).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 col = h > 0.0 ? mix(horizon, top, pow(h, 0.55)) : mix(horizon, bottom, clamp(-h * 4.0, 0.0, 1.0));
        float s = max(dot(normalize(vDir), sunDir), 0.0);
        col += vec3(1.0, 0.75, 0.45) * (pow(s, 600.0) * 3.0 + pow(s, 12.0) * 0.25);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}

/** Texture a griglia da 1 m: aiuta a percepire distanze e velocità. */
function createGridTexture(): THREE.Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size, size);
  // leggera variazione per non sembrare piatto
  for (let i = 0; i < 400; i++) {
    const v = 235 + Math.floor(Math.random() * 20);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(Math.random() * size, Math.random() * size, 3, 3);
  }
  g.strokeStyle = 'rgba(0,0,0,0.22)';
  g.lineWidth = 3;
  g.strokeRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** BoxGeometry con UV in metri, così la griglia ha sempre lato 1 m. */
function boxGeometryWorldUV(b: BoxDef): THREE.BoxGeometry {
  const { x: w, y: h, z: d } = b.size;
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  // Facce in ordine: +x, -x, +y, -y, +z, -z (4 vertici ciascuna)
  const dims: [number, number][] = [
    [d, h], [d, h], [w, d], [w, d], [w, h], [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = dims[f]!;
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    }
  }
  return geo;
}

export function buildMapMeshes(map: MapDef): THREE.Group {
  const group = new THREE.Group();
  const grid = createGridTexture();
  const materials = new Map<number, THREE.MeshStandardMaterial>();
  const mat = (color: number) => {
    let m = materials.get(color);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, map: grid, roughness: 0.9, metalness: 0 });
      materials.set(color, m);
    }
    return m;
  };
  for (const b of map.boxes) {
    if (b.invisible) continue;
    const mesh = new THREE.Mesh(boxGeometryWorldUV(b), mat(b.color));
    mesh.position.set(b.pos.x, b.pos.y, b.pos.z);
    if (b.rot) mesh.rotation.set(b.rot.x, b.rot.y, b.rot.z, 'XYZ');
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
