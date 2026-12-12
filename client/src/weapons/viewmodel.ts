/**
 * Arma in prima persona con le braccia.
 *
 * Vive in una scena separata disegnata SOPRA il mondo (non entra nei muri), con una
 * propria telecamera fissa nell'origine. Tutte le posizioni sono quindi "rispetto agli occhi":
 * +X destra, +Y su, -Z avanti.
 *
 * Mirando, l'arma si sposta finché il punto di mira (mirino o cannocchiale) cade
 * esattamente sull'asse della telecamera: il mirino è il centro dello schermo.
 */
import { asset } from '../asset';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { WeaponDef, WeaponFamily } from '@uf/shared';
import { fitMeta, v3, type WeaponMeta } from './models';

interface FamilyPose {
  /** posizione dell'impugnatura "al fianco" */
  hip: [number, number, number];
  /** distanza occhio-impugnatura mirando */
  ads: number;
}

const POSE: Record<WeaponFamily, FamilyPose> = {
  pistola: { hip: [0.12, -0.125, -0.4], ads: 0.5 },
  revolver: { hip: [0.12, -0.125, -0.4], ads: 0.5 },
  mitra: { hip: [0.15, -0.165, -0.37], ads: 0.38 },
  fucile_assalto: { hip: [0.15, -0.165, -0.37], ads: 0.27 },
  carabina: { hip: [0.15, -0.165, -0.37], ads: 0.27 },
  bullpup: { hip: [0.15, -0.165, -0.37], ads: 0.38 },
  semiautomatico: { hip: [0.15, -0.165, -0.37], ads: 0.28 },
  fucile_pompa: { hip: [0.15, -0.165, -0.37], ads: 0.28 },
  doppietta: { hip: [0.15, -0.165, -0.37], ads: 0.3 },
  precisione: { hip: [0.15, -0.165, -0.37], ads: 0.29 },
};

export interface ViewState {
  /** 0..1, già "addolcito" */
  ads: number;
  /** avanzamento della ricarica 0..1 (null = non ricarica) */
  reload: number | null;
  /** ricarica a colpo singolo (pompa): fase 0..1 del colpo in corso */
  shellPhase: number | null;
  /** estrazione 0..1 (1 = arma pronta) */
  draw: number;
  /** azionamento dopo lo sparo (otturatore/pompa) 0..1, null se fermo */
  cycle: number | null;
  /** velocità orizzontale / velocità di corsa */
  moving: number;
  grounded: boolean;
  sliding: boolean;
  /** movimento del mouse in questo fotogramma (pixel) */
  lookDX: number;
  lookDY: number;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Molla smorzata 1D (rinculo, atterraggi). */
class Spring {
  x = 0;
  v = 0;
  constructor(
    private readonly k: number,
    private readonly damping: number,
  ) {}
  step(dt: number): number {
    // più passi piccoli: stabile anche con fotogrammi lenti
    const n = Math.ceil(dt / (1 / 240));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const a = -this.k * this.x - this.damping * this.v;
      this.v += a * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

function flashTexture(): THREE.Texture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grad.addColorStop(0, 'rgba(255,250,220,1)');
  grad.addColorStop(0.2, 'rgba(255,200,90,0.9)');
  grad.addColorStop(0.5, 'rgba(255,120,30,0.35)');
  grad.addColorStop(1, 'rgba(255,80,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  // punte della stella
  g.globalCompositeOperation = 'lighter';
  g.translate(s / 2, s / 2);
  for (let i = 0; i < 5; i++) {
    g.rotate((Math.PI * 2) / 5 + 0.3);
    const lg = g.createLinearGradient(0, 0, s / 2, 0);
    lg.addColorStop(0, 'rgba(255,220,140,0.9)');
    lg.addColorStop(1, 'rgba(255,140,40,0)');
    g.fillStyle = lg;
    g.beginPath();
    g.moveTo(0, -5);
    g.lineTo(s / 2, 0);
    g.lineTo(0, 5);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// polsi nelle coordinate delle mani (stampati da build_hands.py)
const WRIST_R = new THREE.Vector3(0.016, 0.0265, 0.0757);
const WRIST_L = new THREE.Vector3(-0.04, -0.062, 0.045);

export class Viewmodel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
  private readonly root = new THREE.Group();
  private readonly holder = new THREE.Group();
  private weapon: THREE.Object3D | null = null;
  private def: WeaponDef | null = null;
  private meta: WeaponMeta | null = null;
  private readonly sun = new THREE.DirectionalLight(0xffd2a0, 1.5);

  // braccia
  private readonly skin = new THREE.MeshStandardMaterial({ color: 0xd2a07e, roughness: 0.75 });
  private readonly cloth = new THREE.MeshStandardMaterial({ color: 0x5f5a3d, roughness: 0.95 });
  // mani modellate in Blender (tools/blender/build_hands.py): origine sull'impugnatura / appoggio
  private readonly rHand = new THREE.Group();
  private readonly lHand = new THREE.Group();
  private readonly rArm: THREE.Group;
  private readonly lArm: THREE.Group;
  private lOffset = new THREE.Vector3();
  private pistol = false;

  private readonly flash: THREE.Sprite;
  private flashTime = 0;

  // animazioni
  private readonly kick = new Spring(260, 26);
  private readonly kickRot = new Spring(220, 22);
  private readonly land = new Spring(120, 14);
  private kickSide = 0;
  private swayX = 0;
  private swayY = 0;
  private bobPhase = 0;
  private slideT = 0;
  /** 0..1: arma abbassata nella corsa */
  private sprintT = 0;
  private runFor = 0;
  private sinceShot = 9;
  private kickRoll = 0;
  private wasGrounded = true;
  private time = 0;

  constructor() {
    this.scene.add(this.root);
    this.root.add(this.holder);
    this.scene.add(new THREE.HemisphereLight(0xd8e4f0, 0x6a5a48, 0.45));
    this.scene.add(this.sun, this.sun.target);

    void new GLTFLoader().loadAsync(asset('models/hands.glb')).then((g) => {
      for (const [name, grp] of [['hand_r', this.rHand], ['hand_l', this.lHand]] as const) {
        const m = g.scene.getObjectByName(name) as THREE.Mesh | undefined;
        if (!m) continue;
        const mesh = new THREE.Mesh(m.geometry, this.skin);
        grp.add(mesh);
      }
    });
    this.rArm = this.makeArm();
    this.lArm = this.makeArm();
    this.root.add(this.rArm, this.lArm);

    this.flash = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: flashTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    this.flash.visible = false;
  }

  setSleeveColor(hex: number): void {
    this.cloth.color.setHex(hex);
  }

  setEnvironment(env: THREE.Texture | null): void {
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.25;
  }

  setWeapon(def: WeaponDef, model: THREE.Object3D): void {
    const meta = fitMeta(def.model, model, POSE[def.family].ads);
    if (this.weapon) this.holder.remove(this.weapon);
    this.def = def;
    this.meta = meta;
    this.weapon = model;
    this.holder.add(model);
    // mani attaccate all'arma: si muovono con lei
    this.holder.add(this.rHand, this.lHand);
    this.rHand.position.set(0, 0, 0);
    this.rHand.rotation.set(0, 0, 0);
    // pistola: presa a una mano, come nella tecnica dell'epoca (la sinistra serve solo a ricaricare)
    this.pistol = meta.family === 'Pistol' || meta.family === 'Revolver';
    this.lOffset.set(this.pistol ? -0.03 : 0, this.pistol ? -0.06 : 0, this.pistol ? 0.03 : 0);
    this.lHand.position.copy(v3(meta.support)).add(this.lOffset);
    this.lHand.rotation.set(0, 0, 0);
    this.holder.add(this.flash);
    this.flash.position.copy(v3(meta.muzzle)).add(new THREE.Vector3(0, 0, -0.06));
    const s = 0.22 * def.flash;
    this.flash.scale.set(s, s, s);
  }

  /** Da chiamare a ogni colpo. */
  onShot(): void {
    if (!this.def) return;
    const r = this.def.recoil;
    this.kick.v += r.kickBack * 30;
    this.kickRot.v += r.pitch * 0.09;
    this.sinceShot = 0;
    // un poco di rotazione casuale a ogni colpo: il rinculo non è mai identico
    this.kickRoll += (Math.random() * 2 - 1) * r.pitch * 0.012;
    this.kickSide = (Math.random() * 2 - 1) * r.yaw * 0.01;
    this.flashTime = 0.045;
    this.flash.material.rotation = Math.random() * Math.PI * 2;
  }

  get muzzleLocal(): THREE.Vector3 {
    return this.meta ? v3(this.meta.muzzle) : new THREE.Vector3();
  }

  /** Posizione di un punto dell'arma rispetto agli occhi (spazio della telecamera). */
  pointInView(local: THREE.Vector3): THREE.Vector3 {
    this.holder.updateWorldMatrix(true, false);
    return local.clone().applyMatrix4(this.holder.matrixWorld);
  }

  get ejectLocal(): THREE.Vector3 {
    return this.meta ? v3(this.meta.eject) : new THREE.Vector3();
  }

  setVisible(v: boolean): void {
    this.root.visible = v;
  }

  update(dt: number, st: ViewState, aspect: number, sunInView: THREE.Vector3, fovScale: number): void {
    if (!this.def || !this.meta) return;
    this.time += dt;
    this.camera.aspect = aspect;
    // mirando anche l'arma "si avvicina" un poco (zoom), ma meno del mondo
    this.camera.fov = 58 / Math.pow(fovScale, 0.35);
    this.camera.updateProjectionMatrix();
    this.sun.position.copy(sunInView).multiplyScalar(5);

    const pose = POSE[this.def.family];
    const sight = v3(this.meta.sight);
    const a = st.ads;
    const notAds = 1 - a;

    // --- posizione base: fianco → mira
    const hip = new THREE.Vector3(...pose.hip);
    const ads = new THREE.Vector3(-sight.x, -sight.y, -pose.ads);
    const pos = hip.lerp(ads, a);
    let rx = 0, ry = -0.05 * notAds, rz = 0.02 * notAds;

    // --- respiro e oscillazione col movimento
    const breath = Math.sin(this.time * 1.6);
    pos.y += breath * 0.0018 * (1 - 0.7 * a);
    if (st.grounded && st.moving > 0.05 && !st.sliding) this.bobPhase += dt * (6 + 5 * Math.min(1, st.moving));
    // corsa prolungata senza sparare né mirare: l'arma si abbassa e si inclina (torna su di scatto)
    this.sinceShot += dt;
    const running = st.moving > 0.85 && st.grounded && !st.sliding && a < 0.05 && st.reload === null && st.draw >= 1;
    this.runFor = running ? this.runFor + dt : 0;
    const wantSprint = this.runFor > 0.35 && this.sinceShot > 0.4 ? 1 : 0;
    this.sprintT += (wantSprint - this.sprintT) * (1 - Math.exp(-dt * (wantSprint ? 6 : 18)));
    const sp = this.sprintT * this.sprintT * (3 - 2 * this.sprintT);
    rx -= 0.26 * sp;
    ry += 0.3 * sp;
    rz += 0.22 * sp;
    pos.x += 0.01 * sp;
    pos.y -= 0.035 * sp;
    pos.z += 0.02 * sp;
    const bobAmt = Math.min(1, st.moving) * (st.grounded && !st.sliding ? 1 + 0.7 * sp : 0.2) * (1 - 0.88 * a);
    pos.x += Math.sin(this.bobPhase) * 0.012 * bobAmt;
    pos.y += -Math.abs(Math.cos(this.bobPhase)) * 0.01 * bobAmt;
    rz += Math.sin(this.bobPhase) * 0.02 * bobAmt;

    // --- inerzia del mouse
    const k = 1 - Math.exp(-dt * 10);
    const lim = 0.06;
    const tx = Math.max(-lim, Math.min(lim, -st.lookDX * 0.0009));
    const ty = Math.max(-lim, Math.min(lim, -st.lookDY * 0.0009));
    this.swayX += (tx - this.swayX) * k;
    this.swayY += (ty - this.swayY) * k;
    const swayMul = 1 - 0.75 * a;
    ry += this.swayX * swayMul;
    rx += this.swayY * swayMul;
    pos.x += this.swayX * 0.08 * swayMul;
    pos.y += this.swayY * 0.06 * swayMul;

    // --- atterraggio e scivolata
    if (st.grounded && !this.wasGrounded) this.land.v -= 0.9;
    this.wasGrounded = st.grounded;
    pos.y += this.land.step(dt) * 0.05;
    this.slideT += ((st.sliding ? 1 : 0) - this.slideT) * (1 - Math.exp(-dt * 10));
    rz += 0.32 * this.slideT * notAds;
    pos.x -= 0.03 * this.slideT * notAds;
    pos.y -= 0.02 * this.slideT * notAds;

    // --- rinculo (mirando è più contenuto per non perdere il bersaglio)
    const kickMul = 1 - 0.45 * a;
    pos.z += this.kick.step(dt) * kickMul;
    rx += this.kickRot.step(dt) * kickMul;
    ry += this.kickSide * this.kick.x * 10;
    this.kickRoll *= Math.exp(-dt * 9);
    rz += this.kickRoll * kickMul;

    // --- ricarica: arma inclinata e abbassata, mano sinistra al caricatore
    const lBase = v3(this.meta.support).add(this.lOffset);
    let lTarget = lBase.clone();
    if (st.reload !== null) {
      const p = st.reload;
      const e = smooth(0, 0.15, p) * (1 - smooth(0.82, 1, p));
      rz += 0.55 * e;
      rx += 0.22 * e;
      pos.y -= 0.05 * e;
      pos.z += 0.03 * e;
      const mag = this.meta.mag ? v3(this.meta.mag) : lBase.clone().add(new THREE.Vector3(0, -0.05, 0.12));
      const out = mag.clone().add(new THREE.Vector3(-0.05, -0.2, 0.05));
      if (p < 0.18) lTarget = lBase.clone().lerp(mag, smooth(0.05, 0.18, p));
      else if (p < 0.4) lTarget = mag.clone().lerp(out, smooth(0.18, 0.35, p));
      else if (p < 0.65) lTarget = out.clone().lerp(mag, smooth(0.45, 0.62, p));
      else if (p < 0.8) lTarget = mag.clone().add(new THREE.Vector3(0, 0.02 * Math.sin(((p - 0.65) / 0.15) * Math.PI), 0));
      else lTarget = mag.clone().lerp(lBase, smooth(0.8, 0.95, p));
    }
    if (st.shellPhase !== null) {
      const port = v3(this.meta.eject).add(new THREE.Vector3(-0.03, -0.02, 0));
      const q = Math.sin(st.shellPhase * Math.PI);
      lTarget = lBase.clone().lerp(port, q);
      rz += 0.35;
      rx += 0.08;
    }
    // --- otturatore / pompa dopo lo sparo
    if (st.cycle !== null) {
      const q = Math.sin(st.cycle * Math.PI);
      if (this.def.mode === 'pump') lTarget.z += 0.09 * q;
      else if (this.def.mode === 'bolt') {
        rz += 0.25 * q * notAds + 0.08 * q;
        pos.y -= 0.015 * q;
      }
    }
    this.lHand.position.lerp(lTarget, 1 - Math.exp(-dt * 25));
    const showLeft = !this.pistol || st.reload !== null;
    this.lHand.visible = showLeft;
    this.lArm.visible = showLeft;

    // --- estrazione: l'arma sale da sotto
    const dr = smooth(0, 1, st.draw);
    pos.y -= 0.28 * (1 - dr);
    rx -= 0.9 * (1 - dr);

    this.holder.position.copy(pos);
    this.holder.rotation.set(rx, ry, rz, 'YXZ');

    // --- lampo alla volata
    this.flashTime -= dt;
    this.flash.visible = this.flashTime > 0;

    // --- avambracci: dal polso verso un gomito fuori schermo
    this.holder.updateWorldMatrix(true, true);
    const rW = WRIST_R.clone().applyMatrix4(this.rHand.matrixWorld);
    const lW = WRIST_L.clone().applyMatrix4(this.lHand.matrixWorld);
    this.placeArm(this.rArm, rW, new THREE.Vector3(0.22, -0.78, 0.22));
    this.placeArm(this.lArm, lW, new THREE.Vector3(-0.14, -0.82, 0.12));
  }

  /** Avambraccio: polso nudo, manica con il risvolto; origine al polso, lungo +Y. */
  private makeArm(): THREE.Group {
    const g = new THREE.Group();
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.025, 0.06, 14), this.skin);
    wrist.position.y = 0.03;
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.043, 0.9, 14), this.cloth);
    sleeve.position.y = 0.045 + 0.45;
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.008, 8, 18), this.cloth);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = 0.048;
    g.add(wrist, sleeve, cuff);
    return g;
  }

  private placeArm(arm: THREE.Group, wrist: THREE.Vector3, elbow: THREE.Vector3): void {
    arm.position.copy(wrist);
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), elbow.clone().sub(wrist).normalize());
  }
}
