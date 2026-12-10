/**
 * Tastiera e mouse. Usa i codici fisici dei tasti (KeyW, …) così funziona
 * con qualsiasi layout, anche la tastiera italiana.
 */
import type { MoveInput } from '@uf/shared';

export interface InputSettings {
  /** Radianti per pixel di movimento del mouse. */
  sensitivity: number;
  /** Moltiplicatore della sensibilità mentre si mira. */
  aimSensitivityMul: number;
  invertY: boolean;
}

export class Input {
  yaw = 0;
  pitch = 0;
  aiming = false;
  locked = false;
  private keys = new Set<string>();
  /** Tasti premuti una volta (consumati con `consumePressed`). */
  private pressed = new Set<string>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    readonly settings: InputSettings,
  ) {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'F1' || e.code === 'Tab') e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.aiming = false;
    });

    canvas.addEventListener('click', () => this.lock());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousedown', (e) => {
      if (e.button === 2 && this.locked) this.aiming = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.aiming = false;
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) {
        this.keys.clear();
        this.aiming = false;
      }
    });
    document.addEventListener('mousemove', (e) => this.onMouseMove(e));
  }

  lock(): void {
    if (this.locked) return;
    // unadjustedMovement: niente accelerazione del mouse del sistema operativo (se supportato).
    const req = this.canvas.requestPointerLock({ unadjustedMovement: true }) as unknown;
    if (req instanceof Promise) req.catch(() => this.canvas.requestPointerLock());
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.locked) return;
    // Chrome a volte manda salti enormi quando il cursore viene catturato: li ignoriamo.
    if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
    const s = this.settings.sensitivity * (this.aiming ? this.settings.aimSensitivityMul : 1);
    this.yaw -= e.movementX * s;
    this.pitch -= e.movementY * s * (this.settings.invertY ? -1 : 1);
    const lim = Math.PI / 2 - 0.01;
    this.pitch = Math.max(-lim, Math.min(lim, this.pitch));
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  consumePressed(code: string): boolean {
    return this.pressed.delete(code);
  }

  /** Comandi per la simulazione in questo istante. */
  moveInput(): MoveInput {
    const k = (c: string) => (this.keys.has(c) ? 1 : 0);
    return {
      forward: k('KeyW') - k('KeyS'),
      right: k('KeyD') - k('KeyA'),
      yaw: this.yaw,
      jump: this.keys.has('Space'),
      crouch: this.keys.has('ShiftLeft') || this.keys.has('KeyC') || this.keys.has('ControlLeft'),
      aim: this.aiming,
    };
  }
}
