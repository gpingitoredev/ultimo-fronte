/**
 * Visualizzatore dei soldati (pagina /viewer.html): carica i tre .glb,
 * li mostra affiancati e permette di provare ogni animazione.
 * Serve a controllare che l'export da Blender funzioni anche in Three.js.
 */
import { asset } from './asset';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { attachWeapon } from './game/attachWeapon';
import { loadWeaponModel } from './weapons/models';

const FACTIONS = [
  { id: 'us', label: 'Stati Uniti' },
  { id: 'de', label: 'Germania' },
  { id: 'ru', label: 'Unione Sovietica' },
];
const LOOPING = new Set(['idle', 'walk', 'run', 'strafe_l', 'strafe_r', 'crouch_idle', 'crouch_walk', 'slide']);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcdb898);
scene.fog = new THREE.Fog(0xcdb898, 12, 30);
scene.add(new THREE.HemisphereLight(0xdce6f0, 0x9a7a5a, 1.8));
const sun = new THREE.DirectionalLight(0xffcf96, 2.6);
sun.position.set(-3, 6, 6);
sun.intensity = 3.4;
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
scene.add(sun);
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(60, 60),
  new THREE.MeshStandardMaterial({ color: 0xa08a6a, roughness: 1 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 100);
camera.position.set(0.8, 1.5, 5.2);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.95, 0);
controls.update();

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

interface Loaded {
  mixer: THREE.AnimationMixer;
  clips: Map<string, THREE.AnimationClip>;
  current?: THREE.AnimationAction;
}
const loaded: Loaded[] = [];

function play(name: string): void {
  for (const l of loaded) {
    const clip = l.clips.get(name);
    if (!clip) continue;
    const action = l.mixer.clipAction(clip);
    action.reset();
    action.setLoop(LOOPING.has(name) ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = true;
    if (l.current && l.current !== action) action.crossFadeFrom(l.current, 0.15, false);
    action.play();
    l.current = action;
  }
  document.querySelectorAll('#clips button').forEach((b) => b.classList.toggle('on', b.textContent === name));
}

const loader = new GLTFLoader();
const results = await Promise.all(
  FACTIONS.map((f) => loader.loadAsync(asset(`models/soldiers/${f.id}.glb`))),
);
results.forEach((gltf, i) => {
  const root = gltf.scene;
  root.position.x = (i - 1) * 1.1;
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  scene.add(root);
  void loadWeaponModel(['assaultrifle_2', 'submachinegun_2', 'shotgun_3'][i]!).then((w) => attachWeapon(root, w));
  const mixer = new THREE.AnimationMixer(root);
  loaded.push({ mixer, clips: new Map(gltf.animations.map((a) => [a.name, a])) });
});

const names = results[0]!.animations.map((a) => a.name);
const box = document.getElementById('clips')!;
for (const n of names) {
  const b = document.createElement('button');
  b.textContent = n;
  b.onclick = () => play(n);
  box.appendChild(b);
}
play('idle');
Object.assign(window, { __viewer: { loaded, names, play, camera, controls } });

const slow = document.getElementById('slow') as HTMLInputElement;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta() * (slow.checked ? 0.25 : 1);
  for (const l of loaded) l.mixer.update(dt);
  renderer.render(scene, camera);
});
