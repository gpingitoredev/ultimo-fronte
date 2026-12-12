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
  /** mira assistita, 0..1 (mai nelle partite in rete) */
  aimAssist: number;
}

export class Input {
  yaw = 0;
  pitch = 0;
  aiming = false;
  firing = false;
  locked = false;
  /** false nel menu: cliccando sulla mappa non si cattura il mouse */
  allowLock = true;
  /** moltiplicatore di sensibilità deciso dal gioco (es. mirando con lo zoom) */
  sensScale = 1;
  /** movimento del mouse accumulato dall'ultimo `consumeLook` (pixel) */
  private lookDX = 0;
  private lookDY = 0;
  /** scatti della rotellina (+1 / -1) */
  private wheel = 0;
  private keys = new Set<string>();
  /** Tasti premuti una volta (consumati con `consumePressed`). */
  private pressed = new Set<string>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    readonly settings: InputSettings,
  ) {
    window.addEventListener('keydown', (e) => {
      // Nel menu Tab e Spazio devono poter selezionare e attivare i pulsanti.
      if (e.code === 'F1' || (this.locked && (e.code === 'Space' || e.code === 'Tab'))) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.aiming = false;
      this.firing = false;
    });
    window.addEventListener(
      'wheel',
      (e) => {
        if (this.locked) this.wheel += Math.sign(e.deltaY);
      },
      { passive: true },
    );

    canvas.addEventListener('click', () => {
      if (this.allowLock) this.lock();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 2) this.aiming = true;
      if (e.button === 0) this.firing = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.aiming = false;
      if (e.button === 0) this.firing = false;
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) {
        this.keys.clear();
        this.aiming = false;
        this.firing = false;
      }
    });
    document.addEventListener('mousemove', (e) => this.onMouseMove(e));
  }

  lock(): void {
    void this.tryLock();
  }

  private async tryLock(): Promise<void> {
    if (this.locked) return;
    // unadjustedMovement: niente accelerazione del mouse del sistema operativo (se supportato).
    try {
      await this.canvas.requestPointerLock({ unadjustedMovement: true });
    } catch (error) {
      // Un documento senza focus richiede un altro clic. Il messaggio nell'HUD resta visibile.
      if (this.allowLock && error instanceof DOMException && error.name === 'NotSupportedError') {
        try {
          await this.canvas.requestPointerLock();
        } catch { /* Il giocatore può riprovare facendo clic sulla scena. */ }
      }
    }
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.locked) return;
    // Chrome a volte manda salti enormi quando il cursore viene catturato: li ignoriamo.
    if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
    const s = this.settings.sensitivity * this.sensScale;
    this.lookDX += e.movementX;
    this.lookDY += e.movementY;
    this.yaw -= e.movementX * s;
    this.pitch -= e.movementY * s * (this.settings.invertY ? -1 : 1);
    const lim = Math.PI / 2 - 0.01;
    this.pitch = Math.max(-lim, Math.min(lim, this.pitch));
  }

  /** Piccola correzione della visuale (mira assistita). */
  nudge(yaw: number, pitch: number): void {
    this.yaw += yaw;
    this.pitch = Math.max(-1.56, Math.min(1.56, this.pitch + pitch));
  }

  /** Movimento del mouse dall'ultima chiamata (per l'inerzia dell'arma). */
  consumeLook(): { dx: number; dy: number } {
    const r = { dx: this.lookDX, dy: this.lookDY };
    this.lookDX = this.lookDY = 0;
    return r;
  }

  /** Di quanto il mouse ha girato la visuale dall'ultimo `consumeLook` (rad). */
  peekLook(): { yaw: number; pitch: number } {
    const s = this.settings.sensitivity * this.sensScale;
    return { yaw: -this.lookDX * s, pitch: -this.lookDY * s * (this.settings.invertY ? -1 : 1) };
  }

  consumeWheel(): number {
    const w = this.wheel;
    this.wheel = 0;
    return w;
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
      speedMul: 1,
    };
  }
}
