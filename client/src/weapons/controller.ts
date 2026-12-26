/**
 * Il "regista" delle armi del giocatore: due slot (primaria, secondaria), sparo,
 * proiettili, effetti, suoni, interfaccia e mira.
 *
 * - fixedUpdate: a passo fisso (60 Hz) come la simulazione: sparo e proiettili;
 * - frameUpdate: a ogni fotogramma: animazioni, effetti, interfaccia.
 */
import * as THREE from 'three';
import {
  DEFAULT_LOADOUT,
  Rng,
  currentSpread,
  createWeaponState,
  fireBullet,
  getWeapon,
  stepBullet,
  tickWeapon,
  type Bullet,
  type BulletTarget,
  type HitZone,
  type Vec3,
  type WeaponDef,
  type PhysicsWorld,
  type WeaponState,
} from '@uf/shared';
import type { Sfx } from '../audio/sfx';
import type { WeaponHud } from '../ui/weaponHud';
import type { Effects } from './effects';
import { loadWeaponModel } from './models';
import type { Viewmodel } from './viewmodel';

const DEG = Math.PI / 180;
const PLAYER_ID = 1;

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/** Chi può essere colpito dai proiettili del giocatore (bersagli di prova o soldati della partita). */
export interface ShootTargets {
  bulletTargets(): BulletTarget[];
  damage(id: number, amount: number, hit: { zone: HitZone; point: Vec3; weapon: string; distance: number }): { killed: boolean } | null;
}

export interface TickContext {
  eye: THREE.Vector3;
  yaw: number;
  pitch: number;
  trigger: boolean;
  aiming: boolean;
  moveFrac: number;
  grounded: boolean;
  velocity: THREE.Vector3;
}

interface LiveBullet {
  b: Bullet;
  tracer: number | null;
}

export class WeaponController {
  readonly slots: WeaponState[] = [];
  active = 0;
  private lastActive = 1;
  private reloadPressed = false;
  private readonly rng = new Rng(20240606);
  private readonly bullets: LiveBullet[] = [];
  private adsRaw = 0;
  /** mira "addolcita" 0..1 */
  ads = 0;
  private cycle: { t: number; total: number } | null = null;
  private readonly muzzleWorld = new THREE.Vector3();
  private readonly timers: { t: number; fn: () => void }[] = [];
  private loading = 0;
  /** chiamato quando un bersaglio cade (per il registro e il contatore) */
  onKill: ((head: boolean, weaponName: string) => void) | null = null;
  /** chiamato a ogni sparo del giocatore (per far sentire il rumore ai bot) */
  onFire: ((def: WeaponDef, eye: Vec3) => void) | null = null;
  /** se nell'ultimo passo è stata chiesta la ricarica (per il multiplayer) */
  lastReload = false;
  /** 0..1: quanto l'aiuto alla mira frena il rinculo (0 in rete) */
  steady = 0;
  /** correzione dei colpi data dalla mira assistita (rad) */
  readonly bend = { yaw: 0, pitch: 0 };
  /** con chi si scontrano i proiettili (si cambia a seconda della modalità) */
  targets: ShootTargets | null;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly vm: Viewmodel,
    private readonly fx: Effects,
    private readonly sfx: Sfx,
    private readonly hud: WeaponHud,
    targets: ShootTargets | null,
    private readonly physics: PhysicsWorld,
  ) {
    this.targets = targets;
  }

  async init(ids: readonly string[] = DEFAULT_LOADOUT): Promise<void> {
    for (const id of ids) this.slots.push(createWeaponState(getWeapon(id)));
    await this.showActive();
  }

  get current(): WeaponState {
    return this.slots[this.active]!;
  }

  get ids(): string[] {
    return this.slots.map((s) => s.def.id);
  }

  private async showActive(): Promise<void> {
    const w = this.current;
    this.hud.setWeapon(w.def, this.active, this.slots.map((s) => s.def));
    const token = ++this.loading;
    const model = await loadWeaponModel(w.def.model);
    if (token !== this.loading) return; // nel frattempo è stata scelta un'altra arma
    this.vm.setWeapon(w.def, model);
    this.sfx.draw();
  }

  switchTo(i: number): void {
    if (i === this.active || !this.slots[i]) return;
    this.lastActive = this.active;
    this.active = i;
    const w = this.current;
    w.drawing = w.def.drawTime;
    // una ricarica interrotta va ricominciata
    w.reloading = 0;
    this.cycle = null;
    void this.showActive();
  }

  /** Armi nuove e cariche (inizio partita): si riparte con la primaria in mano. */
  /** Armi di nuovo cariche; con `ids` cambia anche tutta la dotazione. */
  refill(ids: readonly string[] = this.ids): void {
    this.slots.splice(0, this.slots.length, ...ids.map((id) => createWeaponState(getWeapon(id))));
    this.active = 0;
    this.cycle = null;
    this.bullets.length = 0;
    void this.showActive();
  }

  /** Equipaggia un'arma nello slot giusto (primaria / secondaria) e la impugna. */
  equip(id: string): void {
    const def = getWeapon(id);
    const slot = def.slot === 'primaria' ? 0 : 1;
    this.slots[slot] = createWeaponState(def);
    this.active = slot;
    void this.showActive();
  }

  handleKeys(input: { consumePressed(code: string): boolean; consumeWheel(): number; isDown(code: string): boolean }): void {
    if (input.consumePressed('Digit1')) this.switchTo(0);
    if (input.consumePressed('Digit2')) this.switchTo(1);
    if (input.consumePressed('KeyQ')) this.switchTo(this.lastActive);
    const wheel = input.consumeWheel();
    if (wheel !== 0) this.switchTo((this.active + (wheel > 0 ? 1 : this.slots.length - 1)) % this.slots.length);
    if (input.consumePressed('KeyR')) this.reloadPressed = true;
  }

  /** Rinculo attuale (radianti) da sommare alla visuale. */
  get recoil(): { pitch: number; yaw: number } {
    return { pitch: this.current.recoilPitch * DEG, yaw: this.current.recoilYaw * DEG };
  }

  get zoom(): number {
    return this.current.def.ads.zoom;
  }

  /** 0..1: quanto si è "dentro" il cannocchiale (solo armi con cannocchiale) */
  get scopeT(): number {
    if (!this.current.def.ads.scope) return 0;
    const t = Math.max(0, Math.min(1, (this.ads - 0.7) / 0.28));
    return t * t * (3 - 2 * t);
  }

  get scoped(): boolean {
    return this.scopeT > 0.5;
  }

  fixedUpdate(dt: number, c: TickContext): void {
    const w = this.current;
    const d = w.def;

    // mira: si avvicina/allontana nel tempo dell'arma; non si mira ricaricando o estraendo
    const canAds = c.aiming && w.drawing <= 0 && (w.reloading <= 0 || d.reloadPerShell > 0);
    this.adsRaw = Math.max(0, Math.min(1, this.adsRaw + (canAds ? 1 : -1) * (dt / d.ads.time)));
    this.ads = smooth(this.adsRaw);

    const kick = w.recoilPitch;
    const ev = tickWeapon(
      w,
      { trigger: c.trigger, reload: this.reloadPressed, ads: this.ads, moveFrac: c.moveFrac, grounded: c.grounded, yaw: c.yaw + this.bend.yaw, pitch: c.pitch + this.bend.pitch },
      dt,
      this.rng,
    );
    // con la mira assistita l'arma sale un po' meno mentre si mira
    if (w.recoilPitch > kick) w.recoilPitch = kick + (w.recoilPitch - kick) * (1 - 0.5 * this.steady * this.ads);
    this.lastReload = this.reloadPressed;
    this.reloadPressed = false;

    if (ev.dryFire) this.sfx.dryFire();
    if (ev.reloadStarted && d.reloadPerShell === 0) this.later(0.12, () => this.sfx.magOut());
    if (ev.reloadFinished && d.reloadPerShell === 0) {
      this.sfx.magIn();
      if (d.mode !== 'break') this.later(0.1, () => this.sfx.charge());
    }
    if (ev.shellInserted) this.sfx.shellIn();
    if (ev.reloadFinished && d.reloadPerShell > 0) this.sfx.pump();

    for (const shot of ev.shots) {
      for (const dir of shot.dirs) {
        const b = fireBullet(d, PLAYER_ID, { x: c.eye.x, y: c.eye.y, z: c.eye.z }, dir, shot.tracer);
        const tracer = this.fx.tracer(this.muzzleWorld, new THREE.Vector3(b.pos.x, b.pos.y, b.pos.z), shot.tracer);
        this.bullets.push({ b, tracer });
      }
      this.sfx.shot(d.sound.kind, d.sound.pitch, d.sound.volume);
      // caricatore quasi vuoto: un "tic" metallico a ogni colpo per avvisare
      if (w.ammo > 0 && w.ammo <= Math.max(2, Math.ceil(d.magazine * 0.2))) this.sfx.lowAmmo(w.ammo / Math.max(1, d.magazine * 0.2));
      this.onFire?.(d, { x: c.eye.x, y: c.eye.y, z: c.eye.z });
      this.vm.onShot();
      this.fx.flashLight(this.muzzleWorld, d.flash);
      if (d.mode === 'bolt' || d.mode === 'pump') {
        const total = Math.min(0.75, (60 / d.rpm) * 0.85);
        this.cycle = { t: 0, total };
        this.later(total * 0.25, () => (d.mode === 'bolt' ? this.sfx.bolt() : this.sfx.pump()));
        this.later(total * 0.45, () => this.ejectShell(c.velocity));
      } else if (d.family !== 'revolver' && d.mode !== 'break') {
        this.ejectShell(c.velocity);
      }
    }

    // proiettili
    const targets = this.targets?.bulletTargets() ?? [];
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const lb = this.bullets[i]!;
      const res = stepBullet(lb.b, dt, (o, dd, maxT) => this.physics.raycast(o, dd, maxT), targets);
      const head = new THREE.Vector3(lb.b.pos.x, lb.b.pos.y, lb.b.pos.z);
      if (lb.tracer !== null) this.fx.moveTracer(lb.tracer, head, lb.b.alive);
      if (!res) continue;
      this.bullets.splice(i, 1);
      if (res.kind === 'world') {
        const p = new THREE.Vector3(res.hit.point.x, res.hit.point.y, res.hit.point.z);
        this.fx.impact(p, new THREE.Vector3(res.hit.normal.x, res.hit.normal.y, res.hit.normal.z), res.hit.surface);
        this.sfx.impact(res.hit.surface, p.distanceTo(c.eye));
      } else if (res.kind === 'target' && this.targets) {
        const r = this.targets.damage(res.targetId, res.damage, { zone: res.zone, point: res.point, weapon: d.name, distance: res.distance });
        const p = new THREE.Vector3(res.point.x, res.point.y, res.point.z);
        const back = new THREE.Vector3(lb.b.vel.x, lb.b.vel.y, lb.b.vel.z).normalize().negate();
        this.fx.impact(p, back, 'flesh');
        if (r) {
          const head = res.zone === 'head';
          this.hud.hit(r.killed ? 'kill' : head ? 'head' : 'body');
          this.hud.damageNumber(p, res.damage, head);
          this.sfx.hit(head, r.killed);
          if (r.killed) {
            this.hud.elimination(head);
            this.onKill?.(head, d.name);
          }
        }
      }
    }

    if (this.cycle) {
      this.cycle.t += dt;
      if (this.cycle.t >= this.cycle.total) this.cycle = null;
    }
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i]!;
      t.t -= dt;
      if (t.t <= 0) {
        this.timers.splice(i, 1);
        t.fn();
      }
    }
  }

  private later(t: number, fn: () => void): void {
    this.timers.push({ t, fn });
  }

  private ejectShell(vel: THREE.Vector3): void {
    const local = this.vm.pointInView(this.vm.ejectLocal);
    const world = this.camera.localToWorld(local.clone());
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const v = right.multiplyScalar(2 + Math.random()).add(up.multiplyScalar(1.6 + Math.random() * 0.8)).add(vel);
    this.fx.shell(world, v);
  }

  /** Aggiorna arma in prima persona, effetti e interfaccia. */
  frameUpdate(dt: number, view: { moving: number; grounded: boolean; sliding: boolean; lookDX: number; lookDY: number; visible: boolean; sunDir: THREE.Vector3 }): void {
    const w = this.current;
    const d = w.def;
    const reload = w.reloading > 0 && d.reloadPerShell === 0 && w.reloadTotal > 0 ? 1 - w.reloading / w.reloadTotal : null;
    const shellPhase = w.reloading > 0 && d.reloadPerShell > 0 ? 1 - Math.max(0, Math.min(1, w.shellTimer / d.reloadPerShell)) : null;
    const sunInView = view.sunDir.clone().applyQuaternion(this.camera.quaternion.clone().invert());
    this.vm.setVisible(view.visible && !this.scoped);
    this.vm.update(
      dt,
      {
        ads: this.ads,
        reload,
        shellPhase,
        draw: d.drawTime > 0 ? 1 - w.drawing / d.drawTime : 1,
        cycle: this.cycle ? this.cycle.t / this.cycle.total : null,
        moving: view.moving,
        grounded: view.grounded,
        sliding: view.sliding,
        lookDX: view.lookDX,
        lookDY: view.lookDY,
      },
      this.camera.aspect,
      sunInView,
      1 + (this.zoom - 1) * this.ads,
    );
    // posizione della volata nel mondo (per traccianti e luce)
    this.camera.updateMatrixWorld();
    this.muzzleWorld.copy(this.camera.localToWorld(this.vm.pointInView(this.vm.muzzleLocal)));

    const spread = currentSpread(w, { ads: this.ads, moveFrac: view.moving, grounded: view.grounded });
    const spreadPx = (Math.tan(spread * DEG) / Math.tan((this.camera.fov * DEG) / 2)) * (window.innerHeight / 2);
    this.hud.update(dt, {
      ammo: w.ammo,
      reserve: w.reserve,
      magazine: d.magazine,
      spreadPx,
      ads: this.ads,
      scope: view.visible ? this.scopeT : 0,
      reload: reload ?? (shellPhase !== null ? w.ammo / d.magazine : null),
      visible: view.visible,
    });
    this.hud.updateNumbers(dt, this.camera, window.innerWidth, window.innerHeight);
  }
}
