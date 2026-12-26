/**
 * QUATTROVENTI: l'altro gioco, con lo stesso motore di Ultimo Fronte.
 *
 * Movimento, armi, bot, suoni ed effetti sono quelli di sempre. Cambiano la mappa, i personaggi,
 * le regole (shared/src/arena) e l'interfaccia. Come in main.ts: simulazione a 60 passi al secondo,
 * disegno alla velocità dello schermo.
 */
import '../ui/theme.css';
import * as THREE from 'three';
import {
  ARENA_MOVEMENT, AimAssist, FIXED_DT, GRENADE, PhysicsWorld, RUNNERS, RapierMotor, buildQuattroventi, createMoveState, eyeHeight, getRunner, horizontalSpeed, initPhysics,
  stepMovement, throwVelocity, windAt, type ArenaEvent, type MoveState,
} from '@uf/shared';
import { Sfx } from '../audio/sfx';
import { PLAYER_ID } from '../game/battle';
import { Footsteps } from '../game/footsteps';
import { tr } from '../i18n';
import { Input } from '../input';
import { PostFX } from '../render/post';
import { createRenderer } from '../render/scene';
import { Lobby } from '../ui/lobby';
import { loadSettings, saveSettings } from '../ui/tuning';
import { WeaponHud } from '../ui/weaponHud';
import { WeaponController } from '../weapons/controller';
import { Effects } from '../weapons/effects';
import { setLivery } from '../weapons/models';
import { Viewmodel } from '../weapons/viewmodel';
import { ArenaBattle, LOOKS } from './arenaBattle';
import { VentiHud } from './hud';
import { paintWeapon } from './livery';
import { VentiMenu, type VentiPrefs } from './menu';
import { WIND_NAME } from './palette';
import { VentiWorld, createSky } from './world';

const DEG = Math.PI / 180;
const BOTS = 11;
const KEY = 'qv.scelte';
const SLEEVE: Record<string, number> = { brina: 0x2f8fd0, duna: 0xf8ead0, fronda: 0x7a9a4e, brace: 0x4a4654 };

function loading(k: number): void {
  const el = document.getElementById('load')!;
  (el.querySelector('u') as HTMLElement).style.width = `${k * 100}%`;
  if (k >= 1) { el.classList.add('via'); setTimeout(() => el.remove(), 700); }
}

function loadPrefs(): VentiPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<VentiPrefs>;
    return { runner: getRunner(p.runner ?? '').id };
  } catch { return { runner: RUNNERS[0]!.id }; }
}

async function main(): Promise<void> {
  await initPhysics();
  loading(0.15);
  const map = buildQuattroventi(), settings = loadSettings(), prefs = loadPrefs();
  setLivery(paintWeapon);

  const canvas = document.getElementById('game') as HTMLCanvasElement, hudRoot = document.getElementById('hud')!;
  const renderer = createRenderer(canvas);
  renderer.toneMapping = THREE.NeutralToneMapping; // colori pieni, non da pellicola
  renderer.toneMappingExposure = 0.86;
  const camera = new THREE.PerspectiveCamera(settings.view.fov, innerWidth / innerHeight, 0.05, 3000);
  camera.rotation.order = 'YXZ';
  const scene = new THREE.Scene();
  scene.add(camera);
  const env = createSky(scene, renderer), world = new VentiWorld(map);
  scene.add(world.group);
  loading(0.35);
  await world.load(renderer);
  loading(0.6);

  const viewmodel = new Viewmodel();
  viewmodel.setEnvironment(scene.environment);
  const post = new PostFX(renderer, scene, camera);
  post.grade = { warmth: 0.01, contrast: 1.0, saturation: 1.14, vignette: 0.12 };
  post.glowFrom = 2.4; // neve e sabbia al sole non devono fare alone: solo lava e luci
  post.overlay = { scene: viewmodel.scene, camera: viewmodel.camera };
  const applyGraphics = () => { const q = post.apply(settings.graphics.preset); env.setShadowQuality(q.shadowMap, q.shadowExtent); };
  applyGraphics();

  const physics = new PhysicsWorld(map), motor = new RapierMotor(physics, ARENA_MOVEMENT), input = new Input(canvas, settings.input);
  const sfx = new Sfx(settings.audio);
  sfx.distantBattle = false;
  const effects = new Effects(scene, (x, z) => map.terrain!.height(x, z));
  effects.onShellLand = () => sfx.shellDrop();
  const hud = new VentiHud(hudRoot, map.arena), weaponHud = new WeaponHud(hudRoot), footsteps = new Footsteps();
  const weapons = new WeaponController(camera, viewmodel, effects, sfx, weaponHud, null, physics);
  await weapons.init(getRunner(prefs.runner).loadout);
  loading(0.8);

  // personaggio scelto, in primo piano nel menu
  const lobby = new Lobby<string>((id) => LOOKS[id]!);
  lobby.frame = { back: 1.62, height: 1.02, spot: 0.44 };
  lobby.setEnvironment(scene.environment);
  await lobby.show(prefs.runner, getRunner(prefs.runner).loadout[0]);

  type State = 'menu' | 'gioco' | 'pausa' | 'fine';
  let mode: State = 'menu';
  let state: MoveState = createMoveState(map.spawn);
  let killer: string | null = null, nadeCool = 0, shakeT = 0, trauma = 0, eye = ARENA_MOVEMENT.standEyeHeight, fov = settings.view.fov, angle = 0.6;
  const prev = new THREE.Vector3(), cur = new THREE.Vector3(), eyePos = new THREE.Vector3(), vel = new THREE.Vector3();
  const shake = (a: number) => (trauma = Math.min(1, trauma + a));
  const place = (s: MoveState, yaw: number) => {
    state = s;
    input.yaw = yaw;
    input.pitch = 0;
    prev.set(s.pos.x, s.pos.y, s.pos.z);
    cur.copy(prev);
  };

  const onArena = (e: ArenaEvent) => {
    switch (e.type) {
      case 'score': {
        if (e.id !== PLAYER_ID) break;
        const notes = [e.head ? tr('alla testa') : '', e.storm ? tr('in burrasca') : ''].filter(Boolean).join(', ');
        weaponHud.hit('kill');
        hud.pop(`+${e.points}`, notes);
        if (e.streak) hud.pop(tr('{n} di fila!', { n: e.streak }), '', 'serie');
        break;
      }
      case 'respawn':
        if (e.id !== PLAYER_ID) break;
        place(battle.player!.move, e.yaw);
        weapons.refill();
        hud.backIn();
        break;
      case 'jet':
        if (e.id === PLAYER_ID) shake(0.25);
        break;
      case 'pickup':
        if (e.id !== PLAYER_ID) break;
        sfx.uiClick();
        hud.pop(e.kind === 'vita' ? tr('Vita') : tr('Granata'), e.kind === 'vita' ? '+60' : '+1');
        break;
      case 'storm':
        if (e.wind) { sfx.zoneAlarm(); hud.pop(tr('Burrasca di {vento}', { vento: WIND_NAME[e.wind] }), tr('punti doppi')); }
        break;
      case 'over':
        mode = 'fine';
        hud.backIn();
        input.allowLock = false;
        document.exitPointerLock();
        setTimeout(() => { if (mode === 'fine' && battle.arena) menu.results(battle.match!, battle.arena, PLAYER_ID); }, 1400);
        break;
    }
  };
  const battle = new ArenaBattle(scene, physics, map, effects, sfx, {
    playerHit: (dmg, from, zone) => {
      shake(zone ? 0.4 : Math.min(0.6, 0.15 + dmg / 80));
      hud.hurt(zone ? null : -(Math.atan2(-(from.x - state.pos.x), -(from.z - state.pos.z)) - input.yaw), dmg);
    },
    feed: (html) => hud.feed(html),
    playerKill: () => {},
    playerOut: () => {},
    zoneShrinking: () => {},
    killed: (victim, attacker) => { if (victim === PLAYER_ID) killer = attacker === null ? null : battle.match!.get(attacker)?.name ?? null; },
  }, onArena);
  battle.onShake = shake;
  weapons.targets = battle;
  weapons.onFire = (def, at) => {
    battle.playerFired(def, at);
    shake(Math.min(0.35, 0.03 + def.recoil.pitch * 0.025 + (def.pellets > 1 ? 0.12 : 0)));
  };

  const go = () => { menu.hide(); mode = 'gioco'; input.allowLock = true; input.lock(); };
  const start = async (o: { time?: number; seed?: number } = {}) => {
    const r = getRunner(prefs.runner);
    weapons.refill(r.loadout);
    viewmodel.setSleeveColor(SLEEVE[r.id]!);
    const sp = await battle.startArena({ runner: r.id, name: settings.profile.name === tr('Soldato') ? tr('Corridore') : settings.profile.name, difficulty: settings.profile.difficulty, bots: BOTS, ...o });
    place(createMoveState(sp.pos), sp.yaw);
    hud.begin(r.id);
    killer = null;
    go();
  };
  const menu = new VentiMenu(settings, prefs, {
    play: () => { sfx.uiStart(); void start(); },
    resume: go,
    quit: () => { battle.stop(); mode = 'menu'; menu.menu(); },
    runner: (id) => { localStorage.setItem(KEY, JSON.stringify(prefs)); sfx.uiClick(); void lobby.show(id, getRunner(id).loadout[0]); },
    changed: (gfx) => { saveSettings(settings); if (gfx) applyGraphics(); },
  });
  menu.menu();
  input.allowLock = false;
  const pause = () => { mode = 'pausa'; input.allowLock = false; menu.pause(); };
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && mode === 'gioco') pause(); });
  addEventListener('mousemove', (e) => { if (mode === 'menu' && e.buttons === 1 && e.clientX > innerWidth * 0.5) lobby.rotateBy(e.movementX); });
  addEventListener('resize', () => { post.resize(); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
  if (import.meta.env.DEV) Object.assign(window, { __qv: { battle, start, input, settings, menu, weapons, camera, renderer, scene, world, prefs, lobby, hud, post, place, get state() { return state; }, get mode() { return mode; }, set mode(m: State) { mode = m; } } });

  // oscillazione del passo, inclinazione, atterraggio
  const feel = { phase: 0, amp: 0, roll: 0, y: 0, v: 0, fall: 0, ground: true };
  const assist = new AimAssist();
  let acc = 0, last = performance.now();
  loading(1);

  const frame = (now: number) => {
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.25));
    last = now;
    if (input.consumePressed('Escape')) { if (mode === 'gioco' && !input.locked) pause(); }
    weapons.handleKeys(input);
    const me = battle.player, alive = !!me?.alive, playing = mode === 'gioco' && input.locked && alive, w = weapons.current.def;

    nadeCool = Math.max(0, nadeCool - dt);
    if (input.consumePressed('KeyG') && playing && nadeCool <= 0) {
      const c = Math.cos(input.pitch), from = { x: state.pos.x - Math.sin(input.yaw) * c * 0.35, y: state.pos.y + eye + Math.sin(input.pitch) * 0.35, z: state.pos.z - Math.cos(input.yaw) * c * 0.35 };
      if (battle.throwGrenade(from, throwVelocity(input.yaw, input.pitch, state.vel))) { nadeCool = GRENADE.cooldown; sfx.charge(); } else sfx.dryFire();
    }

    // --- simulazione: si ferma in pausa e finché il mouse non è nel gioco
    const running = battle.active && ((mode === 'gioco' && input.locked) || mode === 'fine');
    acc = running ? acc + dt : 0;
    while (acc >= FIXED_DT) {
      acc -= FIXED_DT;
      prev.copy(cur);
      if (battle.player!.alive) {
        const raw = input.moveInput(), mul = w.moveMul * battle.player!.speed;
        stepMovement(state, playing ? { ...raw, aim: weapons.ads > 0.5, speedMul: mul } : { ...raw, forward: 0, right: 0, jump: false, speedMul: mul }, FIXED_DT, ARENA_MOVEMENT, motor);
        footsteps.update(state, map, sfx, ARENA_MOVEMENT.runSpeed);
        cur.set(state.pos.x, state.pos.y, state.pos.z);
      }
      battle.fixedStep(FIXED_DT, state, input.yaw, input.pitch, camera.position);
      eyePos.set(state.pos.x, state.pos.y + eye, state.pos.z);
      vel.set(state.vel.x, state.vel.y, state.vel.z);
      const on = playing && battle.player!.alive;
      weapons.fixedUpdate(FIXED_DT, { eye: eyePos, yaw: input.yaw, pitch: input.pitch, trigger: on && input.firing, aiming: on && input.aiming, moveFrac: horizontalSpeed(state.vel) / ARENA_MOVEMENT.runSpeed, grounded: state.grounded, velocity: vel });
    }
    const alpha = acc / FIXED_DT;

    // --- visuale
    eye += (eyeHeight(state, ARENA_MOVEMENT) - eye) * (1 - Math.exp(-dt * 14));
    const speed = horizontalSpeed(state.vel), v = settings.view;
    const hip = v.fov + Math.max(0, Math.min(1, (speed - ARENA_MOVEMENT.runSpeed) / 8)) * v.speedFovKick * 2.2 * (1 - weapons.ads);
    const ads = (2 * Math.atan(Math.tan((v.fov * DEG) / 2) / weapons.zoom)) / DEG;
    fov += (hip + (ads - hip) * weapons.ads - fov) * (1 - Math.exp(-dt * 30));
    input.sensScale = (Math.tan((fov * DEG) / 2) / Math.tan((v.fov * DEG) / 2)) * (weapons.ads > 0.01 ? settings.input.aimSensitivityMul : 1);
    const help = settings.input.aimAssist;
    weapons.steady = help;
    weapons.bend.yaw = weapons.bend.pitch = 0;
    if (playing && help > 0) {
      const r = weapons.recoil, mouse = input.peekLook(), at = { x: prev.x + (cur.x - prev.x) * alpha, y: prev.y + (cur.y - prev.y) * alpha + eye, z: prev.z + (cur.z - prev.z) * alpha };
      const h = assist.step({ eye: at, yaw: input.yaw + r.yaw, pitch: input.pitch + r.pitch, mouseYaw: mouse.yaw, mousePitch: mouse.pitch, ads: input.aiming, firing: input.firing, bulletSpeed: w.bulletSpeed, gravity: w.gravity, vel: state.vel }, battle.assistTargets(alpha), help, dt, (p) => battle.inSight(at, p));
      if (h) { input.nudge(h.yaw, h.pitch); input.sensScale *= h.slow; weapons.bend.yaw = h.bendYaw; weapons.bend.pitch = h.bendPitch; }
    }

    if (mode === 'menu') {
      angle += dt * 0.045;
      camera.position.set(Math.sin(angle) * 74, 40, Math.cos(angle) * 74);
      camera.lookAt(0, -2, 0);
      camera.rotateY(16 * DEG); // l'isola a destra, i testi a sinistra
      fov = 52;
      post.setOverlay(lobby.scene, lobby.camera);
      lobby.update(dt, camera.aspect);
    } else {
      post.setOverlay(viewmodel.scene, viewmodel.camera);
      camera.position.lerpVectors(prev, cur, alpha);
      camera.position.y += eye;
      const cm = v.cameraMotion * (1 - 0.85 * weapons.ads), run = Math.min(1, speed / ARENA_MOVEMENT.runSpeed);
      feel.amp += ((state.grounded && !state.sliding ? run : 0) - feel.amp) * (1 - Math.exp(-dt * 8));
      feel.phase += dt * speed * 1.45;
      if (!state.grounded) feel.fall = Math.max(feel.fall, -state.vel.y);
      else { if (!feel.ground && feel.fall > 3) feel.v -= Math.min(2.4, feel.fall * 0.14); feel.fall = 0; }
      feel.ground = state.grounded;
      const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
      for (let i = 0; i < n; i++) { feel.v += (-180 * feel.y - 18 * feel.v) * h; feel.y += feel.v * h; }
      feel.roll += ((playing ? -input.moveInput().right * 0.02 * run : 0) + (state.sliding ? 0.06 : 0) - feel.roll) * (1 - Math.exp(-dt * 7));
      const side = Math.cos(feel.phase) * 0.018 * feel.amp * cm;
      camera.position.x += Math.cos(input.yaw) * side;
      camera.position.z -= Math.sin(input.yaw) * side;
      camera.position.y += (Math.abs(Math.sin(feel.phase)) * 0.035 * feel.amp + feel.y * 0.12) * cm;
      shakeT += dt;
      trauma = Math.max(0, trauma - dt * 1.4);
      const sh = trauma * trauma * v.cameraMotion * (1 - 0.6 * weapons.ads), q = (f: number, o: number) => Math.sin(shakeT * f + o) * 0.6 + Math.sin(shakeT * f * 2.3 + o * 1.7) * 0.4;
      const r = weapons.recoil;
      if (alive || !battle.arena) camera.rotation.set(input.pitch + r.pitch + feel.y * 0.04 * cm + q(31, 0.3) * 0.022 * sh, input.yaw + r.yaw + q(27, 2.1) * 0.022 * sh, feel.roll * cm + q(23, 4.2) * 0.035 * sh);
      else {
        // eliminati: la visuale sale e guarda l'isola dall'alto fino alla rinascita
        const k = 1 - battle.arena.respawnIn(PLAYER_ID) / 2.6, y = Math.max(state.pos.y, 0) + 2 + k * 9;
        camera.position.set(state.pos.x + Math.sin(input.yaw) * k * 6, y, state.pos.z + Math.cos(input.yaw) * k * 6);
        camera.lookAt(state.pos.x, Math.max(state.pos.y, 0), state.pos.z);
        if (mode === 'gioco') hud.out(killer, battle.arena.respawnIn(PLAYER_ID));
      }
    }
    if (Math.abs(camera.fov - fov) > 0.001) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    sfx.setListener(camera.position, { x: -e[8]!, y: -e[9]!, z: -e[10]! }, { x: e[4]!, y: e[5]!, z: e[6]! });

    const arena = battle.arena, storm = battle.storm, live = mode !== 'pausa' ? dt : 0;
    env.update(mode === 'menu' ? new THREE.Vector3() : camera.position);
    world.update(live, camera.position, storm, arena?.next ?? null, arena?.gone ?? []);
    battle.eye.copy(camera.position);
    if (mode === 'gioco' && alive && battle.match) battle.aimReveal(camera, battle.match.soldiers, PLAYER_ID);
    battle.frame(live, alpha);
    const look = input.consumeLook(), inGame = mode === 'gioco' || mode === 'fine';
    weapons.frameUpdate(live, { moving: speed / ARENA_MOVEMENT.runSpeed, grounded: state.grounded, sliding: state.sliding, lookDX: look.dx, lookDY: look.dy, visible: mode === 'gioco' && alive, sunDir: env.sunDir });
    effects.update(live, camera);
    post.render();

    const inStorm = storm !== null && windAt(state.pos.x, state.pos.z) === storm;
    sfx.gusts = mode === 'menu' ? 0.15 : Math.min(1, Math.max(0, state.pos.y) * 0.03 + (inStorm ? 0.8 : 0) + (state.grounded ? 0 : 0.2));
    sfx.updateAmbience(dt, inGame);
    hud.show(inGame && !(mode === 'fine' && menu.open));
    if (inGame && arena) hud.update(dt, { match: battle.match!, arena, me: PLAYER_ID, x: state.pos.x, z: state.pos.z, yaw: input.yaw, click: mode === 'gioco' && !input.locked, board: input.isDown('Tab'), fps: settings.graphics.showFps });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

main().catch((err) => {
  console.error(err);
  document.getElementById('load')?.remove();
  document.body.append(Object.assign(document.createElement('pre'), { textContent: String(err) }));
});
