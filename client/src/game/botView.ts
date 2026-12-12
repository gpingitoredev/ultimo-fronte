/**
 * Come si vedono i soldati della partita (bot): modello della fazione, arma in mano,
 * animazione scelta dal movimento (camminata, corsa, passi laterali, accovacciato, salto,
 * scivolata, ricarica, morte) con dissolvenze tra un'animazione e l'altra, lampo alla volata.
 *
 * La simulazione va a 60 Hz; qui la posizione e la rotazione vengono interpolate tra gli
 * ultimi due passi, così il movimento resta fluido a qualsiasi frequenza dello schermo.
 */
import { asset } from '../asset';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EMPLACED_GUN, type Soldier } from '@uf/shared';
import { loadWeaponModel, v3, WEAPON_META } from '../weapons/models';
import { attachWeapon } from './attachWeapon';
import { cloneSkinned } from './targets';

/** velocità (m/s) a cui ciascuna animazione di passo va a velocità normale */
const CLIP_SPEED: Record<string, number> = { run: 8.5, walk: 3.4, strafe_l: 4.2, strafe_r: 4.2, crouch_walk: 3 };

interface Visual {
  id: number;
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  clip: string;
  weapon: THREE.Object3D | null;
  weaponId: string;
  loadingWeapon: string;
  prev: THREE.Vector3;
  cur: THREE.Vector3;
  prevYaw: number;
  curYaw: number;
  flash: THREE.Sprite;
  flashTime: number;
  dead: boolean;
  /** ferito a terra: si può rialzare */
  down: boolean;
  reloadTime: number;
  bodyTime: number;
  /** barra della vita (nemici): visibile fino a questo istante (s) */
  barUntil: number;
  bar: { sprite: THREE.Sprite; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture; shown: number; lag: number } | null;
}

function flashTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,245,210,1)');
  grad.addColorStop(0.3, 'rgba(255,200,90,0.85)');
  grad.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class BotView {
  readonly group = new THREE.Group();
  /** dove sta la telecamera: chi ci passa attraverso si nasconde, invece di riempire lo schermo */
  readonly eye = new THREE.Vector3(0, -1e4, 0);
  private readonly visuals = new Map<number, Visual>();
  private models: Record<string, GLTF> | null = null;
  private readonly flashMat = new THREE.SpriteMaterial({ map: flashTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  async load(): Promise<void> {
    if (this.models) return;
    const loader = new GLTFLoader();
    const [us, de, ru] = await Promise.all(['us', 'de', 'ru'].map((f) => loader.loadAsync(asset(`models/soldiers/${f}.glb`))));
    this.models = { us: us!, de: de!, ru: ru! };
  }

  clear(): void {
    for (const v of this.visuals.values()) {
      this.group.remove(v.root);
      v.mixer.stopAllAction();
    }
    this.visuals.clear();
  }

  add(s: Soldier): void {
    if (!this.models) return;
    const g = this.models[s.faction] ?? this.models.us!;
    const root = cloneSkinned(g.scene);
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });
    this.group.add(root);
    const mixer = new THREE.AnimationMixer(root);
    const actions = new Map(g.animations.map((a) => [a.name, mixer.clipAction(a)]));
    for (const once of ['death', 'jump', 'reload']) {
      const a = actions.get(once);
      if (a) {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
      }
    }
    actions.get('idle')?.play();
    mixer.update(Math.random() * 2);
    const flash = new THREE.Sprite(this.flashMat);
    flash.visible = false;
    flash.scale.setScalar(0.45);
    this.group.add(flash);
    const p = new THREE.Vector3(s.move.pos.x, s.move.pos.y, s.move.pos.z);
    this.visuals.set(s.id, {
      id: s.id, root, mixer, actions, clip: 'idle', weapon: null, weaponId: '', loadingWeapon: '',
      prev: p.clone(), cur: p.clone(), prevYaw: s.yaw, curYaw: s.yaw, flash, flashTime: 0, dead: false, down: false, reloadTime: 0, bodyTime: 0, barUntil: 0, bar: null,
    });
  }

  /** Da chiamare dopo ogni passo della simulazione. */
  afterStep(soldiers: readonly Soldier[]): void {
    for (const s of soldiers) {
      const v = this.visuals.get(s.id);
      if (!v) continue;
      v.prev.copy(v.cur);
      v.prevYaw = v.curYaw;
      v.cur.set(s.move.pos.x, s.move.pos.y, s.move.pos.z);
      v.curYaw = s.yaw;
      // arma in mano: si cambia il modello quando cambia l'arma attiva
      const wid = s.weapons[s.active]?.def.model ?? '';
      if (wid && wid !== v.weaponId && wid !== v.loadingWeapon) {
        v.loadingWeapon = wid;
        void loadWeaponModel(wid).then((w) => {
          if (v.loadingWeapon !== wid) return;
          if (v.weapon) v.weapon.parent?.remove(v.weapon);
          attachWeapon(v.root, w);
          // la mitragliatrice delle postazioni si vede già sul treppiede
          w.visible = s.weapons[s.active]?.def.id !== EMPLACED_GUN;
          v.weapon = w;
          v.weaponId = wid;
          v.loadingWeapon = '';
        });
      }
    }
  }

  /** Il soldato ha sparato: lampo alla volata. Ritorna la posizione della volata nel mondo. */
  shot(id: number): THREE.Vector3 | null {
    const v = this.visuals.get(id);
    if (!v || !v.weapon) return null;
    const meta = WEAPON_META[v.weaponId];
    const muzzle = meta ? v3(meta.muzzle) : new THREE.Vector3(0, 0, -0.6);
    v.weapon.updateWorldMatrix(true, false);
    const p = v.weapon.localToWorld(muzzle.add(new THREE.Vector3(0, 0, -0.05)));
    v.flash.position.copy(p);
    v.flash.material.rotation = Math.random() * Math.PI * 2;
    v.flashTime = 0.05;
    return p;
  }

  reload(id: number): void {
    const v = this.visuals.get(id);
    if (v) v.reloadTime = 2;
  }

  /** Mostra la barra della vita sopra la testa per `seconds` secondi (nemico colpito o inquadrato). */
  reveal(id: number, seconds: number): void {
    const v = this.visuals.get(id);
    if (!v || v.dead) return;
    v.barUntil = Math.max(v.barUntil, performance.now() / 1000 + seconds);
    if (!v.bar) v.bar = this.makeBar(v);
  }

  private makeBar(v: Visual): NonNullable<Visual['bar']> {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 18;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true }));
    sprite.renderOrder = 11;
    sprite.position.y = 2.05;
    sprite.visible = false;
    sprite.onBeforeRender = (_r, _s, cam) => {
      const d = cam.position.distanceTo(sprite.getWorldPosition(new THREE.Vector3()));
      const k = Math.max(1, d / 11);
      sprite.scale.set(0.8 * k, 0.1125 * k, 1);
    };
    v.root.add(sprite);
    return { sprite, ctx: c.getContext('2d')!, tex, shown: -1, lag: 100 };
  }

  /** Disegna la barra: rosso per la vita, bianco che "scivola" dietro per il danno appena preso. */
  private drawBar(bar: NonNullable<Visual['bar']>, health: number): void {
    const g = bar.ctx;
    const W = 128, H = 18;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(8, 8, 10, 0.75)';
    g.fillRect(0, 0, W, H);
    const inner = W - 6;
    g.fillStyle = 'rgba(255, 235, 220, 0.85)';
    g.fillRect(3, 3, (inner * Math.max(0, bar.lag)) / 100, H - 6);
    g.fillStyle = health > 35 ? '#e23a2a' : '#ff5a2a';
    g.fillRect(3, 3, (inner * Math.max(0, health)) / 100, H - 6);
    // tacche ogni 25 punti
    g.fillStyle = 'rgba(0, 0, 0, 0.55)';
    for (let i = 1; i < 4; i++) g.fillRect(3 + (inner * i) / 4 - 1, 3, 2, H - 6);
    g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    g.lineWidth = 1.5;
    g.strokeRect(1, 1, W - 2, H - 2);
    bar.tex.needsUpdate = true;
  }

  /** Nome sopra la testa (compagni di squadra): visibile anche attraverso i muri. */
  label(id: number, text: string): void {
    const v = this.visuals.get(id);
    if (!v || v.root.getObjectByName('label')) return;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const g = c.getContext('2d')!;
    g.font = '600 30px -apple-system, "Segoe UI", Arial, sans-serif';
    const w = Math.min(240, g.measureText(text).width + 34);
    g.fillStyle = 'rgba(10, 14, 20, 0.72)';
    g.fillRect((256 - w) / 2, 8, w, 42);
    g.fillStyle = '#6fb4f0';
    g.fillRect((256 - w) / 2, 8, 5, 42);
    g.fillStyle = '#e8f2ff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 128 + 2, 30);
    // freccia verso il basso
    g.fillStyle = '#6fb4f0';
    g.beginPath();
    g.moveTo(120, 52);
    g.lineTo(136, 52);
    g.lineTo(128, 62);
    g.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true }));
    sprite.name = 'label';
    sprite.renderOrder = 10;
    sprite.position.y = 2.15;
    sprite.scale.set(1.1, 0.275, 1);
    // dimensione costante sullo schermo (circa): si ingrandisce con la distanza
    sprite.onBeforeRender = (_r, _s, cam) => {
      const d = cam.position.distanceTo(sprite.getWorldPosition(new THREE.Vector3()));
      // da vicino si rimpicciolisce: un nome grande coprirebbe la mira
      const k = d < 12 ? Math.max(0.3, d / 12) : d / 12;
      sprite.scale.set(1.1 * k, 0.275 * k, 1);
    };
    v.root.add(sprite);
  }

  /** Nomi sopra la testa: nelle scene non servono. */
  showLabels(on: boolean): void {
    for (const v of this.visuals.values()) {
      const l = v.root.getObjectByName('label');
      if (l) l.visible = on && !v.dead;
    }
  }

  /** Ferito: cade a terra ma si può rialzare. */
  fall(id: number): void {
    const v = this.visuals.get(id);
    if (!v || v.dead || v.down) return;
    v.down = true;
    this.play(v, 'death', 0.12);
  }

  rise(id: number): void {
    const v = this.visuals.get(id);
    if (!v || v.dead) return;
    v.down = false;
    this.play(v, 'crouch_idle', 0.5);
  }

  die(id: number): void {
    const v = this.visuals.get(id);
    if (!v || v.dead) return;
    v.dead = true;
    const lbl = v.root.getObjectByName('label');
    if (lbl) lbl.visible = false;
    if (v.bar) v.bar.sprite.visible = false;
    v.barUntil = 0;
    this.play(v, 'death', 0.12);
  }

  /** Aggiorna posizioni interpolate e animazioni. */
  frame(dt: number, alpha: number, soldiers: readonly Soldier[]): void {
    for (const s of soldiers) {
      const v = this.visuals.get(s.id);
      if (!v) continue;
      v.root.position.lerpVectors(v.prev, v.cur, alpha);
      const p = v.root.position, high = this.eye.y - p.y;
      v.root.visible = high < -0.2 || high > 2.1 || Math.hypot(p.x - this.eye.x, p.z - this.eye.z) > 0.6;
      const yaw = v.prevYaw + angDiff(v.curYaw, v.prevYaw) * alpha;
      // il modello guarda verso +Z; nella convenzione di gioco yaw 0 = -Z
      v.root.rotation.y = yaw + Math.PI;
      v.flashTime -= dt;
      v.flash.visible = v.flashTime > 0;
      v.reloadTime -= dt;
      // barra della vita
      if (v.bar) {
        const visible = !v.dead && s.alive && performance.now() / 1000 < v.barUntil;
        v.bar.sprite.visible = visible;
        if (visible) {
          const hp = Math.max(0, Math.round(s.health));
          // la parte bianca segue la vita con un attimo di ritardo (si vede quanto si è tolto)
          v.bar.lag = Math.max(hp, v.bar.lag - dt * 60);
          if (v.bar.lag < hp) v.bar.lag = hp;
          if (hp !== v.bar.shown || v.bar.lag > hp) {
            this.drawBar(v.bar, hp);
            v.bar.shown = hp;
          }
        }
      }
      if (!v.dead && !v.down) this.pickClip(v, s);
      v.mixer.update(dt);
    }
  }

  private pickClip(v: Visual, s: Soldier): void {
    const m = s.move;
    const sp = Math.hypot(m.vel.x, m.vel.z);
    // velocità rispetto a dove guarda: avanti / destra
    const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw);
    const fwd = (m.vel.x * -sn + m.vel.z * -cs);
    const right = (m.vel.x * cs + m.vel.z * -sn);
    let clip: string;
    let rate = 1;
    if (!m.grounded && m.vel.y > 1) clip = 'jump';
    else if (m.sliding) clip = 'slide';
    else if (m.crouching) clip = sp > 0.6 ? 'crouch_walk' : 'crouch_idle';
    else if (sp < 0.5) clip = v.reloadTime > 0 ? 'reload' : 'idle';
    else if (Math.abs(right) > Math.abs(fwd) * 1.2) clip = right > 0 ? 'strafe_r' : 'strafe_l';
    else clip = sp > 5.2 ? 'run' : 'walk';
    const ref = CLIP_SPEED[clip];
    if (ref) rate = Math.max(0.4, Math.min(1.6, sp / ref)) * (clip === 'walk' && fwd < -0.3 ? -1 : 1);
    if (clip !== v.clip) this.play(v, clip, clip === 'jump' ? 0.08 : 0.2);
    const a = v.actions.get(v.clip);
    if (a && ref) a.timeScale = rate;
  }

  private play(v: Visual, clip: string, fade: number): void {
    const next = v.actions.get(clip);
    if (!next) return;
    const prev = v.actions.get(v.clip);
    next.reset();
    next.timeScale = 1;
    next.play();
    if (prev && prev !== next) next.crossFadeFrom(prev, fade, false);
    v.clip = clip;
  }

  /** Posizione del soldato (per i suoni). */
  position(id: number): THREE.Vector3 | null {
    return this.visuals.get(id)?.root.position ?? null;
  }
}

function angDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
