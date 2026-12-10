/**
 * Punto d'ingresso del client.
 *
 * Ciclo di gioco: la simulazione avanza a passo fisso (60 Hz, come farà il server),
 * il rendering va alla velocità dello schermo e interpola tra gli ultimi due passi.
 *
 * Mappe: il borgo (predefinita) oppure la mappa di prova con  ?map=test
 */
import * as THREE from 'three';
import {
  FIXED_DT,
  PhysicsWorld,
  RapierMotor,
  TEST_MAP,
  buildBorgo,
  createMoveState,
  eyeHeight,
  horizontalSpeed,
  initPhysics,
  stepMovement,
  type MapDef,
  type MoveState,
} from '@uf/shared';
import { Music } from './audio/music';
import { Input } from './input';
import { buildBorgoMeshes } from './render/borgo';
import { createEnvironment, type Environment } from './render/environment';
import { Particles } from './render/particles';
import { PostFX } from './render/post';
import { buildMapMeshes, createRenderer, createScene } from './render/scene';
import { Hud } from './ui/hud';
import { createTuningPanel, loadSettings } from './ui/tuning';

async function main(): Promise<void> {
  await initPhysics();
  const useTestMap = new URLSearchParams(location.search).get('map') === 'test';
  const map: MapDef = useTestMap ? TEST_MAP : buildBorgo();

  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const renderer = createRenderer(canvas);
  const settings = loadSettings();
  const camera = new THREE.PerspectiveCamera(settings.view.fov, window.innerWidth / window.innerHeight, 0.05, 3000);
  camera.rotation.order = 'YXZ';

  let scene: THREE.Scene;
  let env: Environment | null = null;
  let particles: Particles | null = null;
  if (useTestMap) {
    scene = createScene();
    scene.add(buildMapMeshes(map));
  } else {
    scene = new THREE.Scene();
    env = await createEnvironment(scene, renderer);
    scene.add(await buildBorgoMeshes(map, renderer));
    particles = new Particles(scene, map.smoke ?? []);
  }

  // effetti e preset grafici
  const post = new PostFX(renderer, scene, camera);
  const applyGraphics = () => {
    const spec = post.apply(settings.graphics.preset);
    env?.setShadowQuality(spec.shadowMap, spec.shadowExtent);
    particles?.configure(spec.smoke, spec.dust);
  };
  applyGraphics();

  const physics = new PhysicsWorld(map);
  const motor = new RapierMotor(physics, settings.movement);
  const input = new Input(canvas, settings.input);
  const hud = new Hud(document.getElementById('hud')!);
  const gui = createTuningPanel(settings, () => motor.applyParams(), applyGraphics);
  const music = new Music(settings.audio);

  const spawns = map.spawns ?? [{ pos: map.spawn, yaw: map.spawnYaw }];
  let spawnIndex = 0;
  let state: MoveState = createMoveState(map.spawn);
  const prevPos = new THREE.Vector3();
  const curPos = new THREE.Vector3();
  const respawn = () => {
    const sp = spawns[spawnIndex++ % spawns.length]!;
    state = createMoveState(sp.pos);
    input.yaw = sp.yaw;
    input.pitch = 0;
    prevPos.set(state.pos.x, state.pos.y, state.pos.z);
    curPos.copy(prevPos);
  };
  respawn();

  // Valori ammorbiditi per la telecamera
  let eye = settings.movement.standEyeHeight;
  let fov = settings.view.fov;

  window.addEventListener('resize', () => {
    post.resize();
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  // Solo in sviluppo: accesso dalla console del browser per il debug.
  if (import.meta.env.DEV) {
    Object.assign(window, {
      __uf: { get state() { return state; }, input, settings, music, renderer, scene, camera, applyGraphics, map, respawn, post },
    });
  }

  let accumulator = 0;
  let last = performance.now();

  const frame = (now: number) => {
    // limitato tra 0 e 0.25 s: il primo timestamp può essere prima di `last`, e dopo una pausa evitiamo la "spirale"
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.25));
    last = now;

    // Tasti "una volta"
    if (input.consumePressed('F1') || input.consumePressed('KeyP')) {
      if (gui._hidden) {
        gui.show();
        document.exitPointerLock();
      } else gui.hide();
    }
    if (input.consumePressed('KeyR')) respawn();

    // --- Simulazione a passo fisso ---
    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      prevPos.copy(curPos);
      const cmd = input.locked ? input.moveInput() : { ...input.moveInput(), forward: 0, right: 0, jump: false };
      stepMovement(state, cmd, FIXED_DT, settings.movement, motor);
      if (state.pos.y < -30) respawn();
      curPos.set(state.pos.x, state.pos.y, state.pos.z);
      accumulator -= FIXED_DT;
    }
    const alpha = accumulator / FIXED_DT;

    // --- Telecamera ---
    const k = 1 - Math.exp(-dt * 14);
    eye += (eyeHeight(state, settings.movement) - eye) * k;
    const speed = horizontalSpeed(state.vel);
    const v = settings.view;
    const kick = Math.max(0, Math.min(1, (speed - settings.movement.runSpeed) / 8)) * v.speedFovKick;
    const targetFov = input.aiming ? v.aimFov : v.fov + kick;
    fov += (targetFov - fov) * (1 - Math.exp(-dt * 12));
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position.lerpVectors(prevPos, curPos, alpha);
    camera.position.y += eye;
    camera.rotation.set(input.pitch, input.yaw, 0);

    env?.update(camera.position);
    particles?.update(dt, camera.position);
    post.render();

    const stato = state.sliding ? 'scivolata' : !state.grounded ? 'in aria' : state.crouching ? 'accovacciato' : 'a terra';
    hud.setLocked(input.locked);
    music.setMood(input.locked ? 'battle' : 'lobby');
    music.update(dt);
    hud.update(dt, { speed, state: stato, pos: state.pos, aiming: input.aiming });

    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

main().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f88;padding:20px">${String(err)}</pre>`);
});
