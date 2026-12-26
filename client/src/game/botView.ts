/**
 * Come si vedono i soldati della partita (bot): modello della fazione, arma in mano,
 * animazione scelta dal movimento (camminata, corsa, passi laterali, accovacciato, salto,
 * scivolata, ricarica, morte) con dissolvenze tra un'animazione e l'altra, lampo alla volata.
 *
 * La simulazione va a 60 Hz; qui la posizione e la rotazione vengono interpolate tra gli
 * ultimi due passi, così il movimento resta fluido a qualsiasi frequenza dello schermo.
 *
 * Con tanti soldati (24 in LAN) il costo maggiore è disegnarli. Per questo:
 *  - chi è fuori dall'inquadratura non si disegna (e nemmeno la sua ombra, se è lontana);
 *  - da lontano non proietta ombra (non si vedrebbe comunque);
 *  - da lontano l'animazione si aggiorna meno spesso (a 80 m nessuno nota la differenza);
 *  - a morte finita lo scheletro non si aggiorna più.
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
/** oltre questa distanza (m) il soldato non proietta ombra */
const SHADOW_DIST = 45;
/** ogni quanto si aggiorna l'animazione, secondo la distanza (s): 0 = a ogni fotogramma */
const animStep = (d: number) => (d < 25 ? 0 : d < 60 ? 1 / 30 : d < 120 ? 1 / 15 : 1 / 8);
/** dopo quanto la morte è finita e lo scheletro può restare fermo (s) */
const DEATH_DONE = 3;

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
  /** parti del corpo (per accendere e spegnere l'ombra senza cercarle ogni volta) */
  meshes: THREE.Mesh[];
  shadow: boolean;
  /** tempo accumulato dall'ultimo aggiornamento dell'animazione */
  animAcc: number;
  /** secondi da quando è morto */
  deadFor: number;
  label: THREE.Sprite | null;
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
  protected models: Record<string, GLTF> | null = null;
  private readonly flashMat = new THREE.SpriteMaterial({ map: flashTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });

  constructor(
    scene: THREE.Scene,
    /** modello (.glb) di ogni fazione */
    private readonly looks: Record<string, string> = { us: 'models/soldiers/us.glb', de: 'models/soldiers/de.glb', ru: 'models/soldiers/ru.glb' },
  ) {
    scene.add(this.group);
  }

  async load(): Promise<void> {
    if (this.models) return;
    const loader = new GLTFLoader();
    const all = await Promise.all(Object.entries(this.looks).map(async ([f, url]) => [f, await loader.loadAsync(asset(url))] as const));
    this.models = Object.fromEntries(all);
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
    const g = this.models[s.faction] ?? Object.values(this.models)[0]!;
    const root = cloneSkinned(g.scene);
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      meshes.push(mesh);
      const sk = o as THREE.SkinnedMesh;
      if (sk.isSkinnedMesh) {
        // La sfera che contiene il corpo, presa larga: copre anche le braccia in movimento
        // e il corpo disteso a terra. Così Three.js può saltare chi è fuori dall'inquadratura
        // (prima si disegnavano sempre tutti, anche alle spalle).
        sk.geometry.computeBoundingSphere();
        const sphere = sk.geometry.boundingSphere!.clone();
        sphere.radius *= 1.8;
        sk.boundingSphere = sphere;
        sk.frustumCulled = true;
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
      meshes, shadow: true, animAcc: 0, deadFor: 0, label: null,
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

  /**
   * Nome sopra la testa.
   *  - compagni (azzurro): si vedono anche attraverso i muri, per sapere sempre dove sono
   *  - avversari (rosso): solo se sono a vista (i muri li coprono) e non troppo lontani,
   *    altrimenti il nome diventerebbe un modo per scoprire chi si nasconde
   */
  label(id: number, text: string, kind: 'mate' | 'enemy' = 'mate'): void {
    const v = this.visuals.get(id);
    if (!v || v.label) return;
    const W = 512, H = 128;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    // carattere grande e spesso; se il nome è lungo si stringe per starci
    let size = 60;
    const font = () => `800 ${size}px "Segoe UI", -apple-system, Arial, sans-serif`;
    g.font = font();
    while (g.measureText(text).width > W - 90 && size > 30) {
      size -= 2;
      g.font = font();
    }
    const accent = kind === 'mate' ? '#6fb4f0' : '#f0503c';
    const w = Math.min(W - 8, g.measureText(text).width + 64);
    const x0 = (W - w) / 2, top = 10, boxH = 84;
    // fondo scuro con bordo chiaro: si legge sia sul cielo sia sui muri
    g.fillStyle = 'rgba(8, 12, 18, 0.82)';
    g.fillRect(x0, top, w, boxH);
    g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    g.lineWidth = 3;
    g.strokeRect(x0 + 1.5, top + 1.5, w - 3, boxH - 3);
    g.fillStyle = accent;
    g.fillRect(x0, top, 10, boxH);
    // testo con contorno nero
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 8;
    g.strokeStyle = 'rgba(0, 0, 0, 0.9)';
    g.strokeText(text, W / 2 + 5, top + boxH / 2 + 2);
    g.fillStyle = '#ffffff';
    g.fillText(text, W / 2 + 5, top + boxH / 2 + 2);
    // freccia verso il basso
    g.fillStyle = accent;
    g.beginPath();
    g.moveTo(W / 2 - 16, top + boxH);
    g.lineTo(W / 2 + 16, top + boxH);
    g.lineTo(W / 2, H - 4);
    g.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mate = kind === 'mate';
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: !mate, depthWrite: false, transparent: true });
    const sprite = new THREE.Sprite(mat);
    sprite.name = 'label';
    sprite.renderOrder = 10;
    // la punta della freccia sta sopra la testa: l'etichetta cresce verso l'alto, non copre il soldato
    sprite.center.set(0.5, 0);
    sprite.position.y = 2.15;
    const BASE_W = 1.9, BASE_H = BASE_W * (H / W);
    sprite.scale.set(BASE_W, BASE_H, 1);
    // dimensione circa costante sullo schermo: si ingrandisce con la distanza
    sprite.onBeforeRender = (_r, _s, cam) => {
      const d = cam.position.distanceTo(sprite.getWorldPosition(new THREE.Vector3()));
      // da vicino si rimpicciolisce un po': un nome enorme coprirebbe la mira
      const k = d < 10 ? Math.max(0.45, d / 10) : d / 10;
      sprite.scale.set(BASE_W * k, BASE_H * k, 1);
      // sopra la barra della vita (che è a 2,05 m e cresce anche lei con la distanza)
      sprite.position.y = 2.12 + 0.08 * k;
      // avversari: il nome svanisce tra 70 e 90 metri
      if (!mate) mat.opacity = Math.max(0, Math.min(1, (90 - d) / 20));
    };
    v.root.add(sprite);
    v.label = sprite;
  }

  /** Nomi sopra la testa: nelle scene non servono. */
  showLabels(on: boolean): void {
    for (const v of this.visuals.values()) {
      if (v.label) v.label.visible = on && !v.dead;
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

  /** Arena: di nuovo in piedi, in un altro punto della mappa. */
  respawn(s: Soldier): void {
    const v = this.visuals.get(s.id);
    if (!v) return;
    v.dead = v.down = false;
    v.deadFor = v.animAcc = v.reloadTime = 0;
    v.cur.set(s.move.pos.x, s.move.pos.y, s.move.pos.z);
    v.prev.copy(v.cur);
    v.prevYaw = v.curYaw = s.yaw;
    if (v.label) v.label.visible = true;
    v.mixer.stopAllAction();
    v.clip = '';
    this.play(v, 'idle', 0);
  }

  die(id: number): void {
    const v = this.visuals.get(id);
    if (!v || v.dead) return;
    v.dead = true;
    if (v.label) v.label.visible = false;
    if (v.bar) v.bar.sprite.visible = false;
    v.barUntil = 0;
    this.play(v, 'death', 0.12);
  }

  /**
   * Aggiorna posizioni e animazioni.
   * `live`: le posizioni dei soldati sono già quelle di questo istante (LAN, interpolate a ogni
   * fotogramma): si usano così come sono, invece di interpolare tra gli ultimi due passi.
   */
  frame(dt: number, alpha: number, soldiers: readonly Soldier[], live = false): void {
    for (const s of soldiers) {
      const v = this.visuals.get(s.id);
      if (!v) continue;
      if (live) {
        v.root.position.set(s.move.pos.x, s.move.pos.y, s.move.pos.z);
        v.prev.copy(v.root.position);
        v.cur.copy(v.root.position);
        v.prevYaw = v.curYaw = s.yaw;
      } else v.root.position.lerpVectors(v.prev, v.cur, alpha);
      const p = v.root.position, high = this.eye.y - p.y;
      const dist = Math.hypot(p.x - this.eye.x, p.y - this.eye.y, p.z - this.eye.z);
      v.root.visible = high < -0.2 || high > 2.1 || Math.hypot(p.x - this.eye.x, p.z - this.eye.z) > 0.6;
      // ombra solo da vicino (e mai per chi è a terra da un pezzo)
      const shadow = dist < SHADOW_DIST && v.deadFor < DEATH_DONE;
      if (shadow !== v.shadow) {
        v.shadow = shadow;
        for (const m of v.meshes) m.castShadow = shadow;
      }
      const yaw = live ? s.yaw : v.prevYaw + angDiff(v.curYaw, v.prevYaw) * alpha;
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
      if (v.dead) v.deadFor += dt;
      // morte finita: la posa resta quella, inutile ricalcolarla
      if (v.deadFor > DEATH_DONE) continue;
      v.animAcc += dt;
      if (v.animAcc >= animStep(dist)) {
        v.mixer.update(v.animAcc);
        v.animAcc = 0;
      }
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

  /** Dove si vede il soldato in questo istante (tra gli ultimi due passi). */
  smoothPos(id: number, alpha: number): { x: number; y: number; z: number } | null {
    const v = this.visuals.get(id);
    if (!v) return null;
    return { x: v.prev.x + (v.cur.x - v.prev.x) * alpha, y: v.prev.y + (v.cur.y - v.prev.y) * alpha, z: v.prev.z + (v.cur.z - v.prev.z) * alpha };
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
