/** Pagina di prova Vite. Riutilizza i componenti della partita senza toccare il salvataggio. */
import * as T from 'three';
import { buildNormandy, getWeapon, villageLoadout } from '@uf/shared';
import { createRenderer } from '../render/scene';
import { createEnvironment } from '../render/environment';
import { buildBorgoMeshes } from '../render/borgo';
import { PostFX } from '../render/post';
import { GameHud } from './gameHud';
import { WeaponHud } from './weaponHud';
import { loadSettings } from './tuning';

const root = document.querySelector<HTMLElement>('#hud')!;
const map = buildNormandy();
const game = new GameHud(root, map);
const equipment = new WeaponHud(root);
const defs = villageLoadout().map(id => getWeapon(id));
const counts = [18, 7];
let slot = 0, health = 100, kills = 0;
game.setPrompt(false);
function redraw(change = false) {
  const def = defs[slot]!;
  if (change) equipment.setWeapon(def, slot, defs);
  game.update(0, { health, kills, shield: 0, yaw: 0, x: .55, z: 13.2, alive: 12, time: 87, showFps: false });
  equipment.update(0, {
    ammo: counts[slot]!, reserve: def.reserve, magazine: def.magazine,
    spreadPx: 8, ads: 0, scope: 0, reload: null, visible: health > 0,
  });
}
function switchTo(i: number) {
  slot = i;
  redraw(true);
}
document.querySelector('#swap')!.addEventListener('click', () => switchTo(1 - slot));
document.querySelector('#round')!.addEventListener('click', () => {
  counts[slot] = counts[slot]! > 0 ? Math.max(0, counts[slot]! - (slot ? 1 : 3)) : defs[slot]!.magazine;
  redraw();
});
document.querySelector('#health')!.addEventListener('click', () => {
  health = health === 0 ? 100 : health - 25;
  redraw();
});
document.querySelector('#alert')!.addEventListener('click', () => {
  if (!health) health = 100;
  kills++;
  redraw();
  equipment.elimination(kills % 2 === 0);
  game.killFeed('<b class="me">Tu</b> hai eliminato <b>Moreau</b> · ' + defs[slot]!.name);
});
window.addEventListener('keydown', e => {
  if (e.code === 'Digit1' || e.code === 'Digit2') switchTo(e.code === 'Digit1' ? 0 : 1);
});
redraw(true);

// Sfondo della scena reale, ridisegnato solo al caricamento delle risorse e al resize.
const renderer = createRenderer(document.querySelector<HTMLCanvasElement>('#game')!);
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(67, innerWidth / innerHeight, .05, 3000);
camera.position.set(.55, 8.85, 13.2);
camera.lookAt(-.55, 9.12, -6.15);
const [env, town] = await Promise.all([createEnvironment(scene, renderer, Math.PI / 2), buildBorgoMeshes(map, renderer)]);
scene.add(town);
const post = new PostFX(renderer, scene, camera);
const spec = post.apply(loadSettings().graphics.preset);
env.setShadowQuality(spec.shadowMap, spec.shadowExtent);
env.update(camera.position);
function draw() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
  post.resize();
  post.render();
}
window.addEventListener('resize', draw);
T.DefaultLoadingManager.onLoad = draw;
draw();
