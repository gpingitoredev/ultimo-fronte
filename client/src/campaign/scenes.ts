/**
 * Le scene della campagna: lo sbarco e la chiusura. Sono fatte con i modelli del gioco, dal vivo.
 * Durante una scena la partita è ferma: la scena muove la telecamera e le figure, poi lascia il comando.
 */
import * as THREE from 'three';
import type { Mission, Vec3 } from '@uf/shared';
import type { Sfx } from '../audio/sfx';
import type { Battle } from '../game/battle';
import type { Effects } from '../weapons/effects';
import { tr } from '../i18n';

export interface Stagecraft {
  world: THREE.Scene;
  battle: Battle;
  sfx: Sfx;
  fx: Effects;
  shake(a: number): void;
  /** increspatura sull'acqua */
  ripple(x: number, z: number, strength: number): void;
  groundHeight(x: number, z: number): number;
}

export interface Scene {
  /** con il mouse ci si può guardare attorno */
  readonly freeLook: boolean;
  /** 0..1: quanto si è sott'acqua */
  readonly under: number;
  /** battute da dire, quando arriva il momento */
  readonly lines: string[];
  readonly caption: string;
  readonly black: number;
  /** un passo; `quiet` = nessuno sta parlando. Ritorna true quando è finita. */
  step(dt: number, quiet: boolean): boolean;
  camera(c: THREE.PerspectiveCamera): void;
  /** rimette tutto com'era: si chiama anche se la scena viene saltata */
  end(): void;
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const WATER = 0x9fb0aa;

/** Posti nella barca [di lato, in avanti], rispetto al centro; chi gioca sta in mezzo, dietro i suoi. */
const SEATS: [number, number][] = [[0.2, 3.1], [-0.62, 1.35], [0.62, 1.9], [-0.6, 2.35], [0.6, 0.75], [-0.6, -1.5], [0.6, -1.7], [-0.6, -2.5], [0.6, -2.6]];
const MY_SEAT = -0.45;
const TRAVEL = 25;
const DISTANCE = 92;
/** rampa chiusa: ruotata in su di circa cento gradi */
const CLOSED = -1.76;

export class Landing implements Scene {
  readonly freeLook = true;
  readonly caption = '';
  readonly lines: string[] = [];
  under = 0;
  black = 1;
  private t = 0;
  /** secondi da quando la rampa comincia a cadere (-1 = ancora chiusa) */
  private open = -1;
  private wet = false;
  private nextSplash = TRAVEL - 8;
  private readonly shells = [5, 12.5, 17, 21.5];
  private readonly boat: THREE.Object3D;
  private readonly ramp: THREE.Object3D;
  private readonly home: THREE.Vector3;
  private readonly turn: number;
  private readonly others: THREE.Object3D[];
  private readonly eye = new THREE.Vector3();

  constructor(private readonly on: Stagecraft, private readonly crew: readonly number[], private readonly script: readonly string[], private readonly start: Vec3) {
    this.boat = on.world.getObjectByName('barca')!;
    this.ramp = this.boat.getObjectByName('rampa')!;
    this.home = this.boat.position.clone();
    this.turn = this.boat.rotation.y;
    this.ramp.rotation.x = CLOSED;
    // le altre barche della stessa ondata, ai due lati
    this.others = [-17, 21].map((x, i) => {
      const b = this.boat.clone(true);
      b.name = '';
      b.userData.side = x;
      b.userData.lag = i ? 9 : -5;
      on.world.add(b);
      return b;
    });
    this.move();
  }

  private move(): void {
    // arriva veloce e rallenta toccando il fondo
    const k = clamp(this.t / TRAVEL), left = DISTANCE * (1 - k) * (1 - 0.35 * k);
    const swell = 1 - 0.65 * smooth(0.8, 1, k);
    const bob = (p: number) => Math.sin(this.t * 1.25 + p) * 0.16 * swell + Math.sin(this.t * 2.1 + p * 2) * 0.05 * swell;
    this.boat.position.set(this.home.x, this.home.y + bob(0), this.home.z - left);
    this.boat.rotation.set(Math.sin(this.t * 1.25 + 0.9) * 0.028 * swell, this.turn, Math.sin(this.t * 0.9) * 0.03 * swell);
    for (const b of this.others) {
      b.position.set(this.home.x + b.userData.side, this.home.y + bob(b.userData.side), this.home.z - left - b.userData.lag - 6);
      b.rotation.set(Math.sin(this.t * 1.2 + b.userData.side) * 0.035 * swell, this.turn, 0);
    }
    this.boat.updateMatrixWorld();
    this.crew.forEach((id, i) => {
      const seat = SEATS[i];
      if (!seat) return;
      const p = this.boat.localToWorld(new THREE.Vector3(seat[0], 0.2, seat[1]));
      // Brandt parla ai suoi voltando le spalle alla rampa, poi si gira
      this.on.battle.pose(id, p, this.turn + (i === 0 && this.t < TRAVEL - 3 ? 0.15 : Math.PI));
    });
    this.on.battle.showPoses();
  }

  step(dt: number, quiet: boolean): boolean {
    const { sfx, fx } = this.on, before = this.t;
    this.t += dt;
    this.black = 1 - smooth(0.2, 2, this.t);
    if (before < 1.6 && this.t >= 1.6) this.lines.push(...this.script);
    this.move();
    if (this.shells[0] !== undefined && this.t > this.shells[0]) {
      this.shells.shift();
      const side = Math.random() < 0.5 ? -1 : 1;
      const at = new THREE.Vector3(this.boat.position.x + side * (9 + Math.random() * 12), 0, this.boat.position.z + 8 + Math.random() * 18);
      fx.blast(at, 0.75, WATER);
      sfx.blast(at, 0.55);
      sfx.splashAt(at, 1.4);
      this.on.ripple(at.x, at.z, 1);
      this.on.shake(0.5);
    }
    if (this.t > this.nextSplash && this.open < 1.6) {
      // le prime raffiche: spruzzi attorno, poi colpi sulla rampa
      this.nextSplash = this.t + 0.09 + (Math.random() < 0.2 ? 0.9 : 0);
      const close = this.t > TRAVEL - 3.5 && Math.random() < 0.45;
      const at = close
        ? this.boat.localToWorld(new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.6 + Math.random(), this.open < 0 ? 5.15 : 3.4))
        : new THREE.Vector3(this.boat.position.x + (Math.random() - 0.5) * 16, 0.05, this.boat.position.z + 7 + Math.random() * 12);
      fx.impact(at, new THREE.Vector3(0, close ? 0.2 : 1, close ? 1 : 0), close ? 'metal' : 'acqua');
      if (close) sfx.impactAt('metal', at);
      else sfx.splashAt(at, 0.8);
      this.on.ripple(at.x, at.z, 0.3);
    }
    if (this.open < 0) {
      if (this.t > TRAVEL && (quiet || this.t > TRAVEL + 9)) {
        this.open = 0;
        this.on.shake(0.35);
      }
      return false;
    }

    const was = this.open;
    this.open += dt;
    // cade di peso: lenta, poi di schianto
    this.ramp.rotation.x = CLOSED * (1 - clamp(this.open / 0.95) ** 2.4);
    if (was < 0.95 && this.open >= 0.95) {
      const at = this.boat.localToWorld(new THREE.Vector3(0, 0, 6.5));
      sfx.impactAt('metal', at);
      sfx.splashAt(at, 1.8);
      this.on.ripple(at.x, at.z, 1);
      this.on.shake(0.6);
    }
    if (!this.wet && this.open > 2.75) {
      this.wet = true;
      sfx.splashAt({ x: this.eye.x, y: 0, z: this.eye.z }, 2);
      sfx.underwater(true);
    }
    if (this.wet && this.open > 5.5) sfx.underwater(false);
    this.under = smooth(2.7, 2.85, this.open) * (1 - smooth(5.5, 5.75, this.open));
    return this.open > 6.5;
  }

  camera(c: THREE.PerspectiveCamera): void {
    const seat = this.boat.localToWorld(new THREE.Vector3(0.05, 1.86, MY_SEAT));
    if (this.open > 1.35) {
      // di corsa verso la rampa, poi giù: il fondo non si tocca subito
      const run = smooth(1.35, 2.9, this.open), out = this.boat.localToWorld(new THREE.Vector3(0, 1.75, 7.4));
      seat.lerp(out, run);
      seat.y += Math.abs(Math.sin(this.open * 9)) * 0.06 * (1 - run);
      const sink = smooth(2.35, 3.3, this.open) * (1 - smooth(5.1, 6.4, this.open));
      const drift = smooth(2.9, 6.3, this.open);
      seat.x += (this.start.x - seat.x) * drift;
      seat.z += (this.start.z - seat.z) * drift;
      const stand = this.start.y + 1.62;
      seat.y += (stand - seat.y) * drift;
      seat.y = seat.y * (1 - sink) + -0.62 * sink;
      c.rotation.z += Math.sin(this.open * 2.3) * 0.16 * sink;
    }
    this.eye.copy(seat);
    c.position.copy(seat);
  }

  end(): void {
    this.on.sfx.underwater(false);
    for (const b of this.others) b.removeFromParent();
    this.boat.position.copy(this.home);
    this.boat.rotation.set(0, this.turn, 0);
    this.ramp.rotation.x = 0;
  }
}

/** La spiaggia vista dall'alto mentre Tom finisce la lettera, poi i fatti. */
export class Closing implements Scene {
  readonly freeLook = false;
  readonly under = 0;
  readonly lines: string[] = [];
  caption = '';
  black = 1;
  private t = 0;
  private readAt = -1;

  constructor(private readonly def: NonNullable<Mission['closing']>) {}

  step(dt: number, quiet: boolean): boolean {
    const before = this.t;
    this.t += dt;
    if (before < 2.2 && this.t >= 2.2) this.lines.push(...this.def.lines);
    if (this.readAt < 0 && this.t > 4 && quiet) this.readAt = this.t + 1.2;
    const reading = this.readAt >= 0 ? this.t - this.readAt : -1;
    if (reading > 0) this.caption = tr(this.def.caption);
    // si entra dal nero e si esce nel nero, con il tempo di leggere
    this.black = Math.max(1 - smooth(0.3, 2, this.t), smooth(8, 9.5, reading));
    return reading > 9.6;
  }

  camera(c: THREE.PerspectiveCamera): void {
    const { from, to, look } = this.def, k = smooth(0, 1, this.t / 34);
    c.position.set(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k);
    c.lookAt(look[0], look[1], look[2]);
  }

  end(): void {}
}
