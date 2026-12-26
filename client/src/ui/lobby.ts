/**
 * Lobby 3D: il soldato della fazione scelta, in posa, disegnato sopra lo sfondo del menu.
 * Usa la stessa tecnica della "scena sovrapposta" dell'arma in prima persona.
 */
import { asset } from '../asset';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { attachWeapon } from '../game/attachWeapon';
import { loadWeaponModel } from '../weapons/models';

export type Faction = 'us' | 'de' | 'ru';

/** `F`: i personaggi tra cui si sceglie (le fazioni di Ultimo Fronte, i corridori di Quattroventi). */
export class Lobby<F extends string = Faction> {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private readonly holder = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private revision = 0;
  private held: THREE.Object3D | null = null;
  private readonly cache = new Map<F, Promise<{ scene: THREE.Object3D; clips: THREE.AnimationClip[] }>>();
  private turn = 0;
  private targetTurn = -0.42;

  /** quanto la camera si allontana e si abbassa (personaggi più grandi, a figura intera) */
  frame = { back: 1, height: 1.28, spot: 0.48 };

  constructor(private readonly path = (f: string) => `models/soldiers/${f}.glb`) {
    this.scene.add(this.holder);
    this.scene.add(new THREE.HemisphereLight(0xe8ecf0, 0x5a4a38, 0.9));
    const key = new THREE.DirectionalLight(0xffd2a0, 2.6);
    key.position.set(-3, 4, 4);
    const rim = new THREE.DirectionalLight(0x9ab8ff, 1.6);
    rim.position.set(3, 2, -4);
    this.scene.add(key, rim);
    // ombra finta sotto i piedi
    const g = document.createElement('canvas');
    g.width = g.height = 128;
    const c = g.getContext('2d')!;
    const grad = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, 128, 128);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(g), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.01;
    this.scene.add(shadow);
  }

  setEnvironment(env: THREE.Texture | null): void {
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.35;
  }

  async show(f: F, primary?: string): Promise<void> {
    const revision = ++this.revision;
    let p = this.cache.get(f);
    if (!p) {
      p = new GLTFLoader().loadAsync(asset(this.path(f)))
        .then(g => ({ scene: g.scene, clips: g.animations }));
      this.cache.set(f, p);
      p.catch(() => this.cache.delete(f));
    }
    const id = primary ?? ({ us: 'assaultrifle2_1', de: 'assaultrifle_4', ru: 'submachinegun_2' } as Record<string, string>)[f]!;
    const [{ scene, clips }, model] = await Promise.all([p, loadWeaponModel(id)]);
    if (revision !== this.revision) return;
    this.held?.removeFromParent();
    attachWeapon(scene, model);
    this.held = model;
    if (scene.parent === this.holder) return;
    this.mixer?.stopAllAction();
    this.holder.clear();
    this.holder.add(scene);
    this.mixer = new THREE.AnimationMixer(scene);
    const idle = clips.find((c) => c.name === 'idle');
    if (idle) this.mixer.clipAction(idle).play();
    this.targetTurn = -0.42;
  }

  /** Trascinando col mouse il soldato ruota. */
  rotateBy(dx: number): void {
    this.targetTurn += dx * 0.01;
  }

  update(dt: number, aspect: number): void {
    this.mixer?.update(dt);
    this.turn += (this.targetTurn - this.turn) * (1 - Math.exp(-dt * 6));
    this.holder.rotation.y = this.turn;
    // Inquadratura a mezzo busto, ferma al 74% della larghezza anche durante il ridimensionamento.
    const { back, height: tall, spot } = this.frame;
    const distance = Math.max(2.94, 3.42 / aspect) * back;
    const off = -spot * Math.tan(Math.PI / 12) * distance * aspect;
    const height = tall - Math.min(.38, Math.max(0, distance / back - 2.94) * .22);
    this.camera.aspect = aspect;
    this.camera.position.set(off, height, distance);
    this.camera.lookAt(off, height, 0);
    this.camera.updateProjectionMatrix();
  }
}
