/**
 * Grafica del borgo: moduli istanziati, terreno lastricato/sterrato e valle sullo sfondo.
 *
 * Ogni modulo del kit (muro, tetto, …) viene disegnato con UNA InstancedMesh per materiale,
 * qualunque sia il numero di copie: poche chiamate di disegno anche con migliaia di pezzi.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { MapDef, TerrainDef } from '@uf/shared';

interface ModulePart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

/** Materiali del kit con texture (stesso nome del file in /textures) e quali hanno la mappa delle normali. */
const KIT_TEXTURES = new Set(['wood', 'foliage', 'paint', 'burnt', 'concrete', 'sand', 'plaster', 'stone', 'brick', 'dirt', 'plaster_in', 'roof', 'rubble', 'burlap', 'shutter']);
const KIT_NORMALS = new Set([...KIT_TEXTURES].filter((n) => n !== 'paint' && n !== 'plaster_in'));
const kitCache = new Map<string, THREE.Texture>();

/** Texture del kit con le stesse regole del formato glTF (nessun ribaltamento verticale, ripetuta). */
function kitTexture(url: string, srgb: boolean, anisotropy: number): THREE.Texture {
  let t = kitCache.get(url);
  if (!t) {
    t = new THREE.TextureLoader().load(url);
    t.flipY = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    kitCache.set(url, t);
  }
  return t;
}

/** Carica modules.glb e restituisce, per ogni modulo, le sue parti (una per materiale). */
async function loadKit(url: string, anisotropy: number): Promise<Map<string, ModulePart[]>> {
  const gltf = await new GLTFLoader().loadAsync(url);
  const kit = new Map<string, ModulePart[]>();
  gltf.scene.updateMatrixWorld(true);
  for (const node of gltf.scene.children) {
    const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
    const parts: ModulePart[] = [];
    node.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const geometry = mesh.geometry.clone();
      geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
      const material = mesh.material as THREE.MeshStandardMaterial;
      // le immagini non stanno nel .glb: si prendono da /textures (scaricate una volta, condivise)
      if (KIT_TEXTURES.has(material.name) && !material.map) {
        material.map = kitTexture(`/textures/${material.name}.png`, true, anisotropy);
        if (KIT_NORMALS.has(material.name)) material.normalMap = kitTexture(`/textures/${material.name}_n.png`, false, anisotropy);
        material.needsUpdate = true;
      }
      parts.push({ geometry, material });
    });
    kit.set(node.name, parts);
  }
  return kit;
}

export async function buildBorgoMeshes(map: MapDef, renderer: THREE.WebGLRenderer): Promise<THREE.Group> {
  const group = new THREE.Group();
  group.name = 'borgo';
  const kit = await loadKit('/models/borgo/modules.glb', renderer.capabilities.getMaxAnisotropy());

  // raggruppa i piazzamenti per modulo e stile
  const byModule = new Map<string, NonNullable<MapDef['placements']>>();
  for (const p of map.placements ?? []) {
    const key = p.style ? `${p.m}|${p.style}` : p.m;
    let list = byModule.get(key);
    if (!list) byModule.set(key, (list = []));
    list.push(p);
  }
  const styled = styleMaterials();

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();
  for (const [key, list] of byModule) {
    const [name, style] = key.split('|') as [string, string | undefined];
    const parts = kit.get(name);
    if (!parts) {
      console.warn(`modulo mancante nel kit: ${name}`);
      continue;
    }
    for (const part of parts) {
      const material = (style && styled[style]?.(part.material)) || part.material;
      const inst = new THREE.InstancedMesh(part.geometry, material, list.length);
      inst.name = `${name}:${part.material.name}`;
      const tinted = part.material.name === 'plaster';
      list.forEach((p, i) => {
        q.setFromAxisAngle(up, p.ry);
        pos.set(p.x, p.y, p.z);
        inst.setMatrixAt(i, m4.compose(pos, q, one));
        if (tinted) inst.setColorAt(i, color.setHex(p.tint ?? 0xffffff));
      });
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }
  }

  if (map.terrain) group.add(buildTerrain(map.terrain), buildValley(map.terrain));
  if (map.terrain?.seaLevel !== undefined) group.add(buildSea(map.terrain.seaLevel));
  return group;
}

/** Materiali alternativi per stile: 'norman' = muri in granito e tetti d'ardesia. */
function styleMaterials(): Record<string, (m: THREE.Material) => THREE.Material | null> {
  const cache = new Map<string, THREE.Material>();
  const variant = (base: THREE.Material, tex: string): THREE.Material => {
    const key = `${base.name}:${tex}`;
    let m = cache.get(key);
    if (!m) {
      const mm = (base as THREE.MeshStandardMaterial).clone();
      mm.map = loadTexture(`/textures/${tex}.png`);
      mm.normalMap = loadTexture(`/textures/${tex}_n.png`, true, false);
      mm.color.setHex(0xffffff);
      m = mm;
      cache.set(key, m);
    }
    return m;
  };
  return {
    norman: (m) => (m.name === 'plaster' ? variant(m, 'granite') : m.name === 'roof' ? variant(m, 'slate') : null),
  };
}

/** Mare: piano d'acqua che riflette il cielo, con onde (normal map che scorre). */
function buildSea(level: number): THREE.Mesh {
  const normal = loadTexture('/textures/water_n.png', true, false);
  normal.repeat.set(220, 220);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x2f4a52,
    roughness: 0.12,
    metalness: 0.0,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    transparent: true,
    opacity: 0.88,
  });
  mat.name = 'sea';
  const geo = new THREE.PlaneGeometry(3000, 1500);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, level, 46 + 750);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sea';
  mesh.receiveShadow = true;
  mesh.onBeforeRender = () => {
    const t = performance.now() / 1000;
    normal.offset.set(t * 0.004, t * 0.006);
  };
  return mesh;
}

// ------------------------------------------------------------------ terreno

function loadTexture(url: string, repeat = true, srgb = true): THREE.Texture {
  const t = new THREE.TextureLoader().load(url);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Materiale che mescola ciottolato (strade) e terra (resto) secondo l'attributo `paved`. */
function terrainMaterial(): THREE.MeshStandardMaterial {
  const sand = loadTexture('/textures/sand.png');
  const dirt = loadTexture('/textures/dirt.png');
  const cobble = loadTexture('/textures/cobble.png');
  const cobbleN = loadTexture('/textures/cobble_n.png', true, false);
  const mat = new THREE.MeshStandardMaterial({ map: dirt, normalMap: cobbleN, roughness: 0.95 });
  mat.name = 'terrain';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.cobbleMap = { value: cobble };
    shader.uniforms.sandMap = { value: sand };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float paved;\nattribute float sand;\nvarying float vPaved;\nvarying float vSand;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaved = paved;\nvSand = sand;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D cobbleMap;\nuniform sampler2D sandMap;\nvarying float vPaved;\nvarying float vSand;')
      .replace(
        '#include <map_fragment>',
        `vec4 dirtC = texture2D(map, vMapUv * 0.25);
         vec4 cobC = texture2D(cobbleMap, vMapUv * 0.8);
         vec4 sandC = texture2D(sandMap, vMapUv * 0.33);
         diffuseColor *= mix(mix(dirtC, sandC, vSand), cobC, vPaved * (1.0 - vSand));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 mapN = texture2D(normalMap, vNormalMapUv * 0.8).xyz * 2.0 - 1.0;
         mapN.xy *= normalScale * vPaved;
         normal = normalize(tbn * mapN);`,
      );
  };
  return mat;
}

/** Griglia di 1 m sull'area di gioco (UV in metri). */
function buildTerrain(t: TerrainDef): THREE.Mesh {
  const half = t.half + 15;
  const n = half * 2 + 1;
  const positions = new Float32Array(n * n * 3);
  const uvs = new Float32Array(n * n * 2);
  const paved = new Float32Array(n * n);
  const sand = new Float32Array(n * n);
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const x = -half + ix;
      const z = -half + iz;
      const k = iz * n + ix;
      positions.set([x, t.height(x, z), z], k * 3);
      uvs.set([x, -z], k * 2);
      paved[k] = t.paved(x, z);
      sand[k] = t.sand?.(x, z) ?? 0;
    }
  }
  const index: number[] = [];
  for (let iz = 0; iz < n - 1; iz++) {
    for (let ix = 0; ix < n - 1; ix++) {
      const a = iz * n + ix;
      index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('paved', new THREE.BufferAttribute(paved, 1));
  geo.setAttribute('sand', new THREE.BufferAttribute(sand, 1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, terrainMaterial());
  mesh.name = 'terrain';
  mesh.receiveShadow = true;
  return mesh;
}

/** Fianchi della collina, valle e colline lontane: solo paesaggio. */
function buildValley(t: TerrainDef): THREE.Mesh {
  const rings = 60;
  const segs = 96;
  const r0 = t.half + 14;
  const r1 = 1400;
  const positions: number[] = [];
  const uvs: number[] = [];
  const paved: number[] = [];
  const sandA: number[] = [];
  const hills = (x: number, z: number) => {
    const a = Math.atan2(z, x);
    return 70 * (0.5 + 0.5 * Math.sin(a * 3 + 1.3)) * (0.6 + 0.4 * Math.sin(a * 7 + 0.4));
  };
  for (let r = 0; r <= rings; r++) {
    const rad = r0 + (r1 - r0) * Math.pow(r / rings, 2.2);
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      // quadrato vicino al bordo dell'area di gioco, cerchio lontano
      const sq = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      const blend = Math.min(1, (rad - r0) / 200);
      const k = rad * (sq * (1 - blend) + blend);
      const x = Math.cos(a) * k;
      const z = Math.sin(a) * k;
      const near = t.height(x, z);
      const valleyFloor = -60 + 8 * Math.sin(x * 0.01) * Math.cos(z * 0.013);
      let far = valleyFloor + hills(x, z) * smoothstep(350, 900, rad);
      // dove c'è il mare (a sud) niente colline: il fondale resta sott'acqua
      if (t.seaLevel !== undefined) far = far + (Math.min(far, -25) - far) * smoothstep(-60, 80, z);
      const y = rad < 160 ? Math.max(near, valleyFloor) : far;
      positions.push(x, rad < 120 ? Math.max(near, valleyFloor) : y, z);
      uvs.push(x, -z);
      paved.push(0);
      sandA.push(t.sand?.(x, z) ?? 0);
    }
  }
  const index: number[] = [];
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * (segs + 1) + s;
      const b = a + segs + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('paved', new THREE.Float32BufferAttribute(paved, 1));
  geo.setAttribute('sand', new THREE.Float32BufferAttribute(sandA, 1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mat = terrainMaterial();
  mat.color.setHex(0x7d8a5c); // campagna più verde e scura del paese
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'valley';
  mesh.receiveShadow = true;
  return mesh;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
