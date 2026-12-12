/**
 * Grafica del borgo: moduli istanziati, terreno lastricato/sterrato e valle sullo sfondo.
 *
 * Ogni modulo del kit (muro, tetto, …) viene disegnato con UNA InstancedMesh per materiale,
 * qualunque sia il numero di copie: poche chiamate di disegno anche con migliaia di pezzi.
 */
import * as THREE from 'three';
import { asset } from '../asset';
import { villageKit } from './village';
import { groundShadows } from './shadows';
import { coastKit, headland } from './coast';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { MapDef, TerrainDef } from '@uf/shared';

export interface ModulePart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

/** Materiali del kit con texture (stesso nome del file in /textures) e quali hanno la mappa delle normali. */
const KIT_TEXTURES = new Set(['wood', 'foliage', 'paint', 'burnt', 'concrete', 'sand', 'plaster', 'stone', 'brick', 'dirt', 'plaster_in', 'roof', 'rubble', 'burlap', 'shutter', 'granite']);
const KIT_NORMALS = new Set([...KIT_TEXTURES].filter((n) => n !== 'paint' && n !== 'plaster_in'));
const kitCache = new Map<string, THREE.Texture>();

/** Texture del kit con le stesse regole del formato glTF (nessun ribaltamento verticale, ripetuta). */
function kitTexture(url: string, srgb: boolean, anisotropy: number): THREE.Texture {
  let t = kitCache.get(url);
  if (!t) {
    t = new THREE.TextureLoader().load(asset(url));
    t.flipY = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    kitCache.set(url, t);
  }
  return t;
}

/** Carica modules.glb e restituisce, per ogni modulo, le sue parti (una per materiale). */
export async function loadKit(url: string, anisotropy: number): Promise<Map<string, ModulePart[]>> {
  const gltf = await new GLTFLoader().loadAsync(asset(url));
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

  if (map.terrain?.seaLevel !== undefined) {
    for (const [name, parts] of coastKit()) kit.set(name, parts);
    const plaster=kit.get('wall')!.find(p=>p.material.name==='plaster')!.material;
    for(const [name,parts] of villageKit(plaster)) kit.set(name,parts);
    group.add(headland(), groundShadows(map));
  }

  instancePlacements(group, kit, map.placements ?? [], NO_SHADOW);

  if (map.terrain) group.add(buildTerrain(map.terrain), buildValley(map.terrain));
  return group;
}

/** Pezzi piccoli o sottili: la loro ombra costa più di quanto si veda. */
const NO_SHADOW: ReadonlySet<string> = new Set(['shingle','marram','crop','wild','skyline','cable','drain','ropeBuoy']);

/** Disegna i pezzi piazzati: una InstancedMesh per modulo e materiale. */
export function instancePlacements(group: THREE.Group, kit: Map<string, ModulePart[]>, placements: NonNullable<MapDef['placements']>, noShadow: ReadonlySet<string>): void {
  // raggruppa i piazzamenti per modulo e stile
  const byModule = new Map<string, NonNullable<MapDef['placements']>>();
  for (const p of placements) {
    // L'insegna usa un disegno distinto per bottega, gli infissi il colore per istanza.
    const key = p.m === 'shop' ? 'shop' + p.tint : p.style ? `${p.m}|${p.style}` : p.m;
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
      const tinted = part.material.name === 'plaster' || part.material.name === 'linseed';
      if(name==='crop'||name==='wild') material.side=THREE.DoubleSide;
      list.forEach((p, i) => {
        q.setFromAxisAngle(up, p.ry);
        pos.set(p.x, p.y, p.z);
        inst.setMatrixAt(i, m4.compose(pos, q, one));
        if (tinted) inst.setColorAt(i, color.setHex(p.tint ?? 0xffffff));
      });
      inst.castShadow = !noShadow.has(name);
      inst.receiveShadow = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }
  }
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
      if (tex === 'brick') {
        mm.map.repeat.set(3.2, 3.2);
        mm.normalMap.repeat.copy(mm.map.repeat);
        mm.color.setHex(0xc9b8a8);
        mm.normalScale.setScalar(0.65);
      }
      m = mm;
      cache.set(key, m);
    }
    return m;
  };
  return {
    lime: m => m.name==='roof' ? variant(m,'slate') : null,
    brick44: m => m.name==='plaster' ? variant(m,'brick') : null,
    norman: (m) => (m.name === 'plaster' ? variant(m, 'granite') : m.name === 'roof' ? variant(m, 'slate') : null),
  };
}

// ------------------------------------------------------------------ terreno

export function loadTexture(url: string, repeat = true, srgb = true): THREE.Texture {
  const t = new THREE.TextureLoader().load(asset(url));
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Materiale che mescola ciottolato (strade) e terra (resto) secondo l'attributo `paved`. */
function terrainMaterial(level?: number): THREE.MeshStandardMaterial {
  const sand = loadTexture('/textures/sand.png');
  const dirt = loadTexture('/textures/dirt.png');
  const cobble = loadTexture('/textures/cobble.png');
  const cobbleN = loadTexture('/textures/cobble_n.png', true, false);
  const mat = new THREE.MeshStandardMaterial({ map: dirt, normalMap: cobbleN, roughness: 0.95 });
  mat.name = 'terrain';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.seaLevel = { value: level ?? -1000 };
    shader.uniforms.cobbleMap = { value: cobble };
    shader.uniforms.sandMap = { value: sand };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float paved;\nvarying float vHeight;\nattribute float sand;\nvarying float vPaved;\nvarying float vSand;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeight = position.y; vPaved = paved;\nvSand = sand;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHeight;\nuniform float seaLevel;\nuniform sampler2D cobbleMap;\nuniform sampler2D sandMap;\nvarying float vPaved;\nvarying float vSand;')
      .replace(
        '#include <map_fragment>',
        `vec4 dirtC = texture2D(map, vMapUv * 0.25);
         vec4 cobC = texture2D(cobbleMap, vMapUv * 0.8);
         vec4 sandC = texture2D(sandMap, vMapUv * 0.33);
         if (seaLevel > -99.) {
           float pasture = smoothstep(0.13,0.65, dirtC.g + .37 * texture2D(map, vMapUv * .041).g);
           dirtC.rgb *= mix(vec3(.84,.80,.69), vec3(.57,.84,.44), .27 + .73 * pasture);
           cobC.rgb *= mix(vec3(.75,.79,.80),vec3(.87,.86,.83),texture2D(map,vMapUv*.11).r);
         }
         float wetBeach = vSand * (1. - smoothstep(.06, .48, vHeight - seaLevel + (sandC.r - .4) * .17));
         sandC.rgb *= mix(vec3(1.), vec3(.46, .52, .57), wetBeach);
         diffuseColor *= mix(mix(dirtC, sandC, vSand), cobC, vPaved * (1.0 - vSand));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .43, wetBeach);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 mapN = texture2D(normalMap, vNormalMapUv * 0.8).xyz * 2.0 - 1.0;
         mapN.xy *= normalScale * vPaved * .62;
         normal = normalize(tbn * mapN);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float sheen = max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b));
         outgoingLight = mix(outgoingLight, totalDiffuse + totalSpecular / (1. + 2.8 * sheen), wetBeach);
         #include <opaque_fragment>`,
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
  const mesh = new THREE.Mesh(geo, terrainMaterial(t.seaLevel));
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
      if(t.seaLevel!==undefined && z<48) {
        const land=(1-smoothstep(12,48,z))*smoothstep(80,240,rad);
        far += (10 + 16*Math.sin(x*.024+z*.007) + 10*Math.sin(x*.041-z*.026) - far)*land;
      }
      const shelf = Math.max(near, valleyFloor);
      // Collega la costa alla valle fuori mappa senza il taglio verticale sul mare.
      const blendToValley = t.seaLevel === undefined ? Number(rad >= 160) : smoothstep(107, 235, rad);
      positions.push(x, shelf + blendToValley * (far - shelf), z);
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
  const mat = terrainMaterial(t.seaLevel);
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
