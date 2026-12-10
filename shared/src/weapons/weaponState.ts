/**
 * Stato di un'arma in mano: cadenza, munizioni, ricarica, estrazione,
 * dispersione ("bloom") e rinculo. Logica pura, a passo fisso, uguale su client e server.
 */
import type { WeaponDef } from '../config/weapons.js';
import type { Vec3 } from '../math.js';
import { Rng } from '../maps/borgo/rng.js';

const DEG = Math.PI / 180;

export interface WeaponState {
  def: WeaponDef;
  ammo: number;
  reserve: number;
  /** secondi prima del prossimo colpo possibile */
  cooldown: number;
  /** secondi di ricarica rimanenti (0 = non sta ricaricando) */
  reloading: number;
  reloadTotal: number;
  /** fucili a pompa: tempo al prossimo colpo inserito */
  shellTimer: number;
  /** secondi di estrazione rimanenti */
  drawing: number;
  /** dispersione accumulata sparando (gradi) */
  bloom: number;
  /** rinculo corrente applicato alla visuale (gradi) */
  recoilPitch: number;
  recoilYaw: number;
  /** grilletto premuto al passo precedente (per le armi semiautomatiche) */
  prevTrigger: boolean;
  /** contatore dei colpi (per i traccianti) */
  shotCount: number;
  /** secondi dall'ultimo colpo (il rinculo recupera solo quando si smette di sparare) */
  sinceShot: number;
}

export function createWeaponState(def: WeaponDef): WeaponState {
  return {
    def,
    ammo: def.magazine,
    reserve: def.reserve,
    cooldown: 0,
    reloading: 0,
    reloadTotal: 0,
    shellTimer: 0,
    drawing: def.drawTime,
    bloom: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    prevTrigger: false,
    shotCount: 0,
    sinceShot: 99,
  };
}

export interface WeaponInput {
  trigger: boolean;
  reload: boolean;
  /** 0..1: quanto si sta mirando (transizione inclusa) */
  ads: number;
  /** velocità orizzontale / velocità di corsa (0..1+) */
  moveFrac: number;
  grounded: boolean;
  /** direzione della visuale (radianti), SENZA il rinculo */
  yaw: number;
  pitch: number;
}

export interface Shot {
  /** direzioni dei proiettili (una per pallino) */
  dirs: Vec3[];
  tracer: boolean;
}

export interface WeaponEvents {
  shots: Shot[];
  dryFire: boolean;
  reloadStarted: boolean;
  reloadFinished: boolean;
  /** un colpo inserito (fucili a pompa) */
  shellInserted: boolean;
}

/** Dispersione attuale (gradi). */
export function currentSpread(w: WeaponState, input: Pick<WeaponInput, 'ads' | 'moveFrac' | 'grounded'>): number {
  const s = w.def.spread;
  const base = s.hip + (s.ads - s.hip) * input.ads;
  const move = s.move * Math.min(1, input.moveFrac) * (1 - 0.5 * input.ads);
  const air = input.grounded ? 0 : s.air;
  return base + move + air + w.bloom;
}

/** Direzione da imbardata/beccheggio (stessa convenzione della telecamera: yaw 0 = -Z). */
export function dirFromAngles(yaw: number, pitch: number): Vec3 {
  const cp = Math.cos(pitch);
  return { x: -Math.sin(yaw) * cp, y: Math.sin(pitch), z: -Math.cos(yaw) * cp };
}

/** Direzione casuale dentro un cono di semiapertura `deg` attorno a (yaw, pitch). */
export function spreadDir(yaw: number, pitch: number, deg: number, rng: Rng): Vec3 {
  // distribuzione uniforme nel disco (più colpi verso il centro rispetto al bordo? no: uniforme)
  const r = Math.sqrt(rng.next()) * deg * DEG;
  const a = rng.next() * Math.PI * 2;
  return dirFromAngles(yaw + Math.cos(a) * r / Math.max(0.2, Math.cos(pitch)), pitch + Math.sin(a) * r);
}

function startReload(w: WeaponState, ev: WeaponEvents): void {
  if (w.reloading > 0 || w.reserve <= 0 || w.ammo >= w.def.magazine) return;
  if (w.def.reloadPerShell > 0) {
    w.reloading = 1e9; // finisce quando il serbatoio è pieno o si spara
    w.shellTimer = w.def.reloadPerShell * 1.3;
    w.reloadTotal = 0;
  } else {
    const t = w.ammo === 0 ? w.def.reloadEmptyTime : w.def.reloadTime;
    w.reloading = t;
    w.reloadTotal = t;
  }
  ev.reloadStarted = true;
}

/** Avanza di un passo. `rng` deve essere deterministico (seme condiviso col server). */
export function tickWeapon(w: WeaponState, input: WeaponInput, dt: number, rng: Rng): WeaponEvents {
  const ev: WeaponEvents = { shots: [], dryFire: false, reloadStarted: false, reloadFinished: false, shellInserted: false };
  const d = w.def;
  const pressed = input.trigger && !w.prevTrigger;
  w.prevTrigger = input.trigger;

  w.cooldown = Math.max(0, w.cooldown - dt);
  w.bloom = Math.max(0, w.bloom - d.spread.recovery * dt);

  // il rinculo torna al centro quando si smette di sparare
  w.sinceShot += dt;
  const rec = w.sinceShot > 60 / d.rpm + 0.06 ? d.recoil.recovery * dt : 0;
  w.recoilPitch = Math.sign(w.recoilPitch) * Math.max(0, Math.abs(w.recoilPitch) - rec);
  w.recoilYaw = Math.sign(w.recoilYaw) * Math.max(0, Math.abs(w.recoilYaw) - rec * 0.7);

  if (w.drawing > 0) {
    w.drawing = Math.max(0, w.drawing - dt);
    return ev;
  }

  // --- ricarica
  if (w.reloading > 0) {
    if (d.reloadPerShell > 0) {
      // un colpo alla volta; sparare interrompe la ricarica
      if (pressed && w.ammo > 0) {
        w.reloading = 0;
      } else {
        w.shellTimer -= dt;
        if (w.shellTimer <= 0 && w.reserve > 0 && w.ammo < d.magazine) {
          w.ammo++;
          w.reserve--;
          ev.shellInserted = true;
          w.shellTimer += d.reloadPerShell;
        }
        if (w.ammo >= d.magazine || w.reserve <= 0) {
          w.reloading = 0;
          ev.reloadFinished = true;
          w.cooldown = Math.max(w.cooldown, 0.25);
        }
        return ev;
      }
    } else {
      w.reloading -= dt;
      if (w.reloading <= 0) {
        const need = d.magazine - w.ammo;
        const take = Math.min(need, w.reserve);
        w.ammo += take;
        w.reserve -= take;
        w.reloading = 0;
        ev.reloadFinished = true;
      }
      return ev;
    }
  }

  if (input.reload) startReload(w, ev);
  if (w.reloading > 0) return ev;

  // --- sparo
  const wantsFire = d.mode === 'auto' ? input.trigger : pressed;
  if (wantsFire && w.cooldown <= 0) {
    if (w.ammo <= 0) {
      if (pressed) ev.dryFire = true;
      if (w.reserve > 0) startReload(w, ev);
      return ev;
    }
    w.ammo--;
    w.shotCount++;
    w.sinceShot = 0;
    w.cooldown = 60 / d.rpm;
    const spread = currentSpread(w, input);
    const yaw = input.yaw + w.recoilYaw * DEG;
    const pitch = input.pitch + w.recoilPitch * DEG;
    const dirs: Vec3[] = [];
    for (let i = 0; i < d.pellets; i++) dirs.push(spreadDir(yaw, pitch, spread, rng));
    ev.shots.push({ dirs, tracer: w.shotCount % d.tracerEvery === 0 });
    // rinculo: verticale sempre verso l'alto, laterale casuale
    const k = 1 - (1 - d.recoil.adsMul) * input.ads;
    w.recoilPitch += d.recoil.pitch * k * (0.85 + 0.3 * rng.next());
    w.recoilYaw += d.recoil.yaw * k * (rng.next() * 2 - 1);
    w.bloom = Math.min(d.spread.max, w.bloom + d.spread.perShot);
    if (w.ammo === 0 && w.reserve > 0 && d.mode !== 'auto') {
      // le armi a colpo singolo ricaricano da sole a caricatore vuoto
      w.cooldown = Math.max(w.cooldown, 0.3);
    }
  }
  return ev;
}

/** Danno a una certa distanza (senza moltiplicatori di zona). */
export function damageAt(def: WeaponDef, distance: number): number {
  const { full, zero, minMul } = def.range;
  if (distance <= full) return def.damage;
  const t = Math.min(1, (distance - full) / Math.max(1e-6, zero - full));
  return def.damage * (1 - t * (1 - minMul));
}
