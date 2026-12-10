/**
 * TUTTI i parametri del movimento, in un unico posto.
 * Unità: metri, secondi, m/s, m/s².
 * Nel client si possono modificare dal vivo con il pannello (F1).
 */
export interface MovementParams {
  /** Velocità massima a terra, in piedi (m/s). */
  runSpeed: number;
  /** Velocità massima da accovacciato (non in scivolata). */
  crouchSpeed: number;
  /** Moltiplicatore della velocità mentre miri col tasto destro. */
  aimSpeedMul: number;
  /** Accelerazione a terra: più alta = raggiungi subito la velocità massima. */
  groundAccel: number;
  /** Attrito a terra: quanto in fretta ti fermi lasciando i tasti. */
  groundFriction: number;
  /** Sotto questa velocità l'attrito agisce come se fossi a questa velocità (frenata decisa). */
  stopSpeed: number;

  /** Accelerazione in aria. */
  airAccel: number;
  /** Velocità "desiderata" massima in aria: bassa = controllo stile strafe (si guadagna velocità girando). */
  airWishSpeed: number;

  /** Gravità (m/s², positiva verso il basso). */
  gravity: number;
  /** Velocità verticale iniziale del salto. */
  jumpSpeed: number;
  /** Tenendo premuto salto, risalti appena tocchi terra (bunny hop). */
  autoHop: boolean;
  /** Tempo in cui un salto premuto un po' prima di atterrare viene comunque eseguito. */
  jumpBufferTime: number;
  /** Tempo in cui puoi ancora saltare dopo essere uscito da un bordo. */
  coyoteTime: number;

  /** Velocità minima per iniziare una scivolata. */
  slideMinSpeed: number;
  /** Spinta aggiunta all'inizio della scivolata (solo se il recupero è finito). */
  slideBoost: number;
  /** Attrito durante la scivolata (basso = scivoli lontano). */
  slideFriction: number;
  /** Durata massima della scivolata. */
  slideDuration: number;
  /** Tempo di recupero prima che una nuova scivolata dia di nuovo la spinta. */
  slideBoostCooldown: number;
  /** Sotto questa velocità la scivolata finisce. */
  slideEndSpeed: number;
  /** Quanto puoi sterzare in scivolata (accelerazione). */
  slideSteer: number;

  /** Limite assoluto di velocità orizzontale. */
  maxHorizontalSpeed: number;

  /** Forma del giocatore. */
  radius: number;
  standHeight: number;
  crouchHeight: number;
  standEyeHeight: number;
  crouchEyeHeight: number;
  /** Altezza massima di un gradino salito automaticamente. */
  stepHeight: number;
  /** Pendenza massima percorribile (gradi). */
  maxSlopeDeg: number;
}

export const DEFAULT_MOVEMENT: Readonly<MovementParams> = Object.freeze({
  runSpeed: 8.5,
  crouchSpeed: 3.6,
  aimSpeedMul: 0.6,
  groundAccel: 140,
  groundFriction: 7,
  stopSpeed: 3,

  airAccel: 60,
  airWishSpeed: 1.4,

  gravity: 24,
  jumpSpeed: 8,
  autoHop: true,
  jumpBufferTime: 0.12,
  coyoteTime: 0.1,

  slideMinSpeed: 6,
  slideBoost: 4,
  slideFriction: 1.1,
  slideDuration: 0.9,
  slideBoostCooldown: 0.7,
  slideEndSpeed: 3.5,
  slideSteer: 10,

  maxHorizontalSpeed: 24,

  radius: 0.35,
  standHeight: 1.8,
  crouchHeight: 1.1,
  standEyeHeight: 1.62,
  crouchEyeHeight: 0.95,
  stepHeight: 0.45,
  maxSlopeDeg: 50,
});

/** Copia modificabile dei parametri (per il pannello di regolazione o per i test). */
export const createMovementParams = (overrides: Partial<MovementParams> = {}): MovementParams => ({
  ...DEFAULT_MOVEMENT,
  ...overrides,
});
