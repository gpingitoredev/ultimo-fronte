/**
 * Cielo HDRI, luce del sole e nebbia.
 * La direzione del sole viene letta da sky.json (posizione del sole nell'immagine HDR),
 * così la luce e le ombre coincidono con il sole che si vede nel cielo.
 */
import { asset } from '../asset';
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

export interface Environment {
  sun: THREE.DirectionalLight;
  /** direzione verso il sole (normalizzata) */
  sunDir: THREE.Vector3;
  /** segue il giocatore con la "scatola" delle ombre */
  update(center: THREE.Vector3): void;
  setShadowQuality(mapSize: number, extent: number): void;
}

/** Converte (u, v) dell'immagine equirettangolare nella direzione usata da Three.js. */
function dirFromEquirect(u: number, v: number): THREE.Vector3 {
  const phi = (u - 0.5) * Math.PI * 2;
  const theta = (v - 0.5) * Math.PI;
  return new THREE.Vector3(Math.cos(theta) * Math.cos(phi), Math.sin(theta), Math.cos(theta) * Math.sin(phi)).normalize();
}

/**
 * Copia del cielo per lo sfondo in cui il sole basso e il suo alone non abbagliano più:
 * solo entro ~30° dal sole la luminosità viene compressa (in modo graduale) verso quella del
 * cielo circostante; il resto del cielo resta identico. L'illuminazione usa il cielo originale.
 */
function tameSky(tex: THREE.DataTexture): THREE.DataTexture {
  const { data, width, height } = tex.image as { data: Uint16Array | Float32Array; width: number; height: number };
  const half = data instanceof Uint16Array;
  const read = (i: number) => (half ? THREE.DataUtils.fromHalfFloat(data[i]!) : data[i]!);
  const lumAt = (i: number) => 0.2126 * read(i * 4) + 0.7152 * read(i * 4 + 1) + 0.0722 * read(i * 4 + 2);
  // direzione di un pixel (stessa mappatura per tutti: basta per misurare angoli)
  const dir = (x: number, y: number): [number, number, number] => {
    const lon = ((x + 0.5) / width) * Math.PI * 2;
    const lat = ((y + 0.5) / height - 0.5) * Math.PI;
    return [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
  };
  // il sole è il pixel più luminoso
  let sunI = 0, sunL = -1;
  for (let i = 0; i < width * height; i++) {
    const l = lumAt(i);
    if (l > sunL) {
      sunL = l;
      sunI = i;
    }
  }
  const sd = dir(sunI % width, Math.floor(sunI / width));
  const angle = (x: number, y: number) => {
    const d = dir(x, y);
    return Math.acos(Math.max(-1, Math.min(1, d[0] * sd[0] + d[1] * sd[1] + d[2] * sd[2])));
  };
  // luminosità del cielo "normale" attorno al sole (anello tra 30° e 40°)
  const ring: number[] = [];
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const a = angle(x, y);
      if (a > 0.52 && a < 0.7) ring.push(lumAt(y * width + x));
    }
  }
  ring.sort((p, q) => p - q);
  const ref = ring[Math.floor(ring.length / 2)] ?? 1;
  const knee = ref * 1.15;
  const ceiling = ref * 0.9;
  const out = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const r = read(i * 4), g = read(i * 4 + 1), b = read(i * 4 + 2);
      let k = 1;
      const a = angle(x, y);
      if (a < 0.6) {
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (lum > knee) {
          const over = lum - knee;
          const tamed = (knee + (ceiling * over) / (over + ceiling)) / lum;
          // peso: pieno vicino al sole, nullo a 34°
          const t = Math.max(0, Math.min(1, (0.6 - a) / 0.45));
          k = 1 + (tamed - 1) * (t * t * (3 - 2 * t));
        }
      }
      out[i * 4] = r * k;
      out[i * 4 + 1] = g * k;
      out[i * 4 + 2] = b * k;
      out[i * 4 + 3] = 1;
    }
  }
  const t = new THREE.DataTexture(out, width, height, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = tex.colorSpace;
  // il caricatore HDR capovolge l'immagine: la copia deve fare lo stesso, o il cielo va sottosopra
  t.flipY = tex.flipY;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Colore medio dell'orizzonte nell'HDR: lo usiamo per la nebbia, così si fonde col cielo. */
function horizonColor(tex: THREE.DataTexture): THREE.Color {
  const { data, width, height } = tex.image as { data: Uint16Array | Float32Array; width: number; height: number };
  const half = data instanceof Uint16Array;
  const read = (i: number) => (half ? THREE.DataUtils.fromHalfFloat(data[i]!) : data[i]!);
  const c = new THREE.Color(0, 0, 0);
  let n = 0;
  const row0 = Math.floor(height * 0.5);
  for (let y = row0; y < row0 + Math.max(2, Math.floor(height * 0.03)); y++) {
    for (let x = 0; x < width; x += 4) {
      const i = (y * width + x) * 4;
      c.r += read(i);
      c.g += read(i + 1);
      c.b += read(i + 2);
      n++;
    }
  }
  return c.multiplyScalar(1 / n);
}

/**
 * @param rotationY rotazione del cielo attorno all'asse verticale (radianti):
 *   serve a mettere il sole dalla parte giusta per ogni mappa.
 */
export async function createEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer, rotationY = 0): Promise<Environment> {
  const [hdr, info] = await Promise.all([
    new HDRLoader().loadAsync(asset('env/sky.hdr')),
    fetch(asset('env/sky.json')).then((r) => r.json() as Promise<{ sunU: number; sunV: number }>),
  ]);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  // lo sfondo è una copia "addomesticata": il sole basso e il suo alone abbagliavano tutto in controluce
  scene.background = tameSky(hdr as unknown as THREE.DataTexture);
  scene.backgroundIntensity = 0.7;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(hdr).texture;
  scene.environmentIntensity = 0.45;
  scene.backgroundRotation.set(0, rotationY, 0);
  scene.environmentRotation.set(0, rotationY, 0);
  pmrem.dispose();

  // nebbia leggera dello stesso colore dell'orizzonte
  const fog = horizonColor(hdr as unknown as THREE.DataTexture).multiplyScalar(0.5);
  scene.fog = new THREE.FogExp2(fog, 0.0042);

  const sunDir = dirFromEquirect(info.sunU, info.sunV).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotationY);
  // sole troppo basso = ombre lunghissime: alziamo un poco la luce rispetto al disco solare
  const lightDir = sunDir.clone();
  lightDir.y = Math.max(lightDir.y, 0.32);
  lightDir.normalize();

  const sun = new THREE.DirectionalLight(0xffc48a, 3.2);
  sun.castShadow = true;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  let extent = 50;
  const setShadowQuality = (mapSize: number, ext: number) => {
    extent = ext;
    sun.shadow.mapSize.set(mapSize, mapSize);
    const cam = sun.shadow.camera;
    cam.left = -ext;
    cam.right = ext;
    cam.top = ext;
    cam.bottom = -ext;
    cam.near = 1;
    cam.far = 300;
    cam.updateProjectionMatrix();
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  };
  setShadowQuality(2048, 50);

  const tmp = new THREE.Vector3();
  return {
    sun,
    sunDir,
    setShadowQuality,
    update(center) {
      // muovi la scatola delle ombre a passi di un texel: evita lo "sfarfallio" dei bordi
      const texel = (extent * 2) / sun.shadow.mapSize.x;
      tmp.copy(center);
      tmp.x = Math.round(tmp.x / texel) * texel;
      tmp.z = Math.round(tmp.z / texel) * texel;
      sun.target.position.copy(tmp);
      sun.position.copy(tmp).addScaledVector(lightDir, 150);
    },
  };
}
