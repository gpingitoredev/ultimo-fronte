/** Anteprima di sviluppo. Condivide scena, shader e movimento con il client della partita. */
import { asset } from '../asset';
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  FIXED_DT, PhysicsWorld, RapierMotor, buildNormandy, createMoveState, emptyInput,
  horizontalSpeed, initPhysics, stepMovement, waterDepth,
} from '@uf/shared';
import { supplyModels } from '../supplyView';
import { Sfx } from '../audio/sfx';
import { Footsteps } from '../game/footsteps';
import { buildBorgoMeshes } from '../render/borgo';
import { createEnvironment } from '../render/environment';
import { Particles } from '../render/particles';
import { PostFX } from '../render/post';
import { createRenderer } from '../render/scene';
import { Surf } from '../render/surf';
import { icon } from '../ui/icons';
import { emblemSvg } from '../ui/logo';
import { loadSettings } from '../ui/tuning';

const status = document.querySelector<HTMLElement>('#status')!;
const title = document.querySelector('h1')!;
const hint = document.querySelector<HTMLElement>('#hint')!;
const pause = document.querySelector<HTMLButtonElement>('#pause')!;
const nav = document.querySelector('nav')!;
document.querySelector('#home')!.insertAdjacentHTML('afterbegin', icon('back') + emblemSvg(36, 'coast'));

type View = { label: string; name: string; eye: T.Vector3Tuple; target: T.Vector3Tuple; fov: number };
const views: View[] = [
  { label: 'Pontile', name: 'Il pontile ovest', eye: [-44.9, 4.6, 49.8], target: [-51.4, 3.48, 59.65], fov: 52 },
  { label: 'Battigia', name: 'La barca arenata', eye: [-29.3, 2.58, 46.5], target: [-23.8, .83, 52.15], fov: 42 },
  { label: 'Faro', name: 'Il faro', eye: [-118, 5, 87], target: [-121, 14.8, 151], fov: 55 },
  { label: 'Panorama', name: 'La costa', eye: [-49, 18, 89], target: [-8, 2, 40], fov: 62 },
  { label: 'Guado', name: 'Andata e ritorno', eye: [-51.8, 3.36, 55.8], target: [-48.4, 1.04, 53], fov: 44 },
  { label: 'Corso', name: 'La strada del porto', eye: [.55,8.85,13.2],target:[-.55,9.12,-6.15],fov:67 },
  { label: 'Piazza', name: 'Il mercato', eye: [0.3, 9.45, -9.83], target: [2, 11.46, -23], fov: 72 },
  { label: 'Paese', name: 'Il borgo normanno', eye: [-24,34,32],target: [3,6.45,-23.89],fov:64 },
  { label: 'Reparto', name: 'I tre soldati', eye: [3.1, 2.03, 55.68], target: [3.1, 1.94, 54.15], fov: 36 },
];

async function preview() {
  const canvas = document.querySelector('canvas')!;
  const renderer = createRenderer(canvas);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(48, innerWidth / innerHeight, .05, 3000);
  const controls = new OrbitControls(camera, canvas);
  controls.maxPolarAngle = Math.PI / 2;
  controls.enablePan = false;
  controls.minDistance = .45;
  controls.maxDistance = 150;
  const settings = loadSettings();
  const map = buildNormandy();
  const t = map.terrain!;
  const sea = new Surf(t);
  const loader = new GLTFLoader();
  const [env, coast, models] = await Promise.all([
    createEnvironment(scene, renderer, Math.PI / 2),
    buildBorgoMeshes(map, renderer),
    Promise.all(['us', 'de', 'ru'].map(f => loader.loadAsync(asset(`models/soldiers/${f}.glb`)))),
    initPhysics(),
  ]);
  scene.add(coast, sea.mesh);
  supplyModels(scene,map.supplies??[]);
  const particles = new Particles(scene, map.smoke ?? []);
  const post = new PostFX(renderer, scene, camera);
  const spec = post.apply(settings.graphics.preset);
  env.setShadowQuality(spec.shadowMap, spec.shadowExtent);
  particles.configure(spec.smoke, spec.dust);

  // Luce di riempimento riservata al primo piano dei volti.
  const fill = new T.HemisphereLight(0xfff4ea, 0xc1ccdc, 1.03);
  scene.add(fill);
  const actors = models.map(({ scene: root, animations }, i) => {
    scene.add(root);
    root.traverse(o => {
      if (o instanceof T.Mesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; }
    });
    const mixer = new T.AnimationMixer(root);
    // Nel provino a mani libere le braccia seguono il passo, senza toccare le clip della partita.
    const action = (name: string) => {
      const clip = animations.find(a => a.name === name)!.clone();
      clip.tracks = clip.tracks.filter(track => !/^(upper_arm|forearm|hand)[LR]\./.test(track.name));
      return mixer.clipAction(clip);
    };
    const arms = ['L', 'R'].map(side => {
      const arm = root.getObjectByName('upper_arm' + side)!;
      const rest = arm.quaternion.clone();
      root.getObjectByName('forearm' + side)!.rotateX(.29);
      return { arm, rest };
    });
    const idle = action('idle').play();
    mixer.update(i * .49);
    return { root, arms, mixer, idle, walk: action('walk') };
  });

  // Nel guado solo la direzione è automatica. Il motore calcola spostamenti, attrito e appoggio.
  const motor = new RapierMotor(new PhysicsWorld(map), settings.movement);
  const sfx = new Sfx(settings.audio);
  const start = () => createMoveState({ x: -48.4, y: t.height(-48.4, 53) + .03, z: 53 });
  let state = start(), steps = new Footsteps(), direction = 1, acc = 0;
  let active: View, paused = false;
  const walker = actors[0];
  const cmd = { ...emptyInput(), forward: 1, speedMul: .58 };
  const lastPos = new T.Vector3(), nextPos = new T.Vector3(), delta = new T.Vector3();
  function walk(dt: number) {
    acc += dt;
    while (acc >= FIXED_DT) {
      if (state.pos.z > 69.5) direction = -1;
      if (state.pos.z < 53) direction = 1;
      cmd.yaw = direction > 0 ? Math.PI : 0;
      lastPos.copy(nextPos);
      stepMovement(state, cmd, FIXED_DT, settings.movement, motor);
      nextPos.copy(state.pos);
      steps.update(state, map, sfx, settings.movement.runSpeed);
      acc -= FIXED_DT;
    }
    const root = walker.root;
    delta.copy(root.position);
    root.position.lerpVectors(lastPos, nextPos, acc / FIXED_DT);
    delta.subVectors(root.position, delta);
    controls.target.add(delta);
    camera.position.add(delta);
    const speed = horizontalSpeed(state.vel);
    const depth = Math.round(100 * waterDepth(state.pos.y, t.seaLevel));
    const yaw = direction === 1 ? 0 : Math.PI;
    root.rotation.y = T.MathUtils.lerp(root.rotation.y, yaw, 1 - Math.exp(-14 * dt));
    walker.walk.timeScale = speed / 3.4;
    walker.mixer.update(dt);
    const swing = .37 * Math.cos(2 * Math.PI * walker.walk.time / walker.walk.getClip().duration);
    walker.arms.forEach(({ arm, rest }, i) => {
      arm.quaternion.copy(rest);
      arm.rotateX((i ? swing : -swing) - .08);
    });
    hint.textContent = (direction > 0 ? 'Verso il mare' : 'Verso riva') + '   ·   Profondità ' +
      depth + ' cm   ·   ' + speed.toFixed(1).replace('.', ',') + ' m/s';
  }

  function projection() {
    camera.aspect = innerWidth / innerHeight;
    // In verticale mantieni visibile il gruppo anche ai bordi dell'inquadratura.
    const minAspect = active.label === 'Reparto' ? 1.62 : 1.2;
    const half = T.MathUtils.degToRad(active.fov / 2);
    camera.fov = Math.min(115, T.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) * Math.max(1, minAspect / camera.aspect))));
    camera.updateProjectionMatrix();
  }
  function show(view: View) {
    active = view;
    controls.target.set(...view.target);
    camera.position.set(...view.eye);
    controls.update();
    projection();
    title.textContent = view.name;
    nav.querySelectorAll('button').forEach((el, i) => el.setAttribute('aria-pressed', String(view === views[i])));
    hint.textContent = 'Trascina per ruotare  ·  Scorri per lo zoom';
    fill.visible = view.label === 'Reparto';
    actors.forEach(({ root, idle, walk }, i) => {
      root.visible = active.label === 'Reparto';
      const x = 3.1 + (i - 1) * .54;
      root.position.set(x, t.height(x, 54.15), 54.15);
      root.rotation.y = (1 - i) * .32;
      actors[i].arms.forEach(({ arm, rest }) => arm.quaternion.copy(rest));
      walk.stop();
      idle.play();
      actors[i].mixer.update(0);
    });
    if (active.label === 'Guado') {
      direction = 1;
      state = start();
      nextPos.copy(state.pos);
      lastPos.copy(nextPos);
      acc = 0;
      steps = new Footsteps();
      steps.onSplash = (x, z, intensity) => sea.splash(x, z, intensity);
      walker.root.position.copy(nextPos);
      walker.root.rotation.y = 0;
      walker.root.visible = true;
      walker.idle.stop();
      walker.walk.play();
      walker.mixer.update(0);
      walk(0);
    }
  }
  for (const view of views) {
    const button = document.createElement('button');
    button.textContent = view.label;
    button.onclick = () => show(view);
    nav.appendChild(button);
  }
  show(views.find(v=>v.label.toLowerCase()===location.hash.slice(1))??views[0]);
  const pauseLabel = () => {
    pause.innerHTML = paused ? icon('gioca') + ' Riprendi' : icon('pause') + ' Pausa';
  };
  pauseLabel();
  pause.disabled = false;
  pause.onclick = () => {
    paused = !paused;
    pauseLabel();
  };
  window.addEventListener('resize', () => { projection(); post.resize(); });
  status.textContent = '';
  let last = performance.now();
  // Anche in pausa si può cambiare l'inquadratura, senza ridisegnare a schermo fermo.
  let dirty = true;
  controls.addEventListener('change', () => { dirty = true; });
  window.addEventListener('resize', () => { dirty = true; });
  nav.addEventListener('click', () => { dirty = true; });
  renderer.setAnimationLoop(ms => {
    const dt = paused ? 0 : T.MathUtils.clamp((ms - last) / 1000, 0, .15);
    last = ms;
    if (paused && !dirty) return;
    dirty = false;
    if (active.label === 'Guado' && !paused) walk(dt);
    if (active.label === 'Reparto') actors.forEach(a => a.mixer.update(dt));
    controls.update();
    env.update(camera.position);
    particles.update(dt, camera.position);
    sea.update(dt);
    post.render();
  });
}

preview().catch(error => {
  status.textContent = 'Caricamento non riuscito. Riprova aggiornando la pagina.';
  console.error(error);
});
