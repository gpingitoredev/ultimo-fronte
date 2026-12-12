/**
 * Pannello per regolare i parametri mentre si gioca (F1 o P).
 * I valori modificati vengono ricordati nel browser (localStorage).
 */
import GUI from 'lil-gui';
import { DEFAULT_MOVEMENT, type MovementParams } from '@uf/shared';
import type { InputSettings } from '../input';
import { tr } from '../i18n';

export interface ViewSettings {
  fov: number;
  aimFov: number;
  /** Gradi di FOV aggiunti quando vai molto veloce. */
  speedFovKick: number;
  /** oscillazione della testa, inclinazioni, scossoni (0 = disattivati) */
  cameraMotion: number;
}

export interface GraphicsSettings {
  preset: 'basso' | 'medio' | 'alto';
  showFps: boolean;
}

export const DEFAULT_GRAPHICS: GraphicsSettings = { preset: 'medio', showFps: false };

export interface ProfileSettings {
  name: string;
  faction: 'us' | 'de' | 'ru';
  /** difficoltà dei bot nel battle royale */
  difficulty: 'recluta' | 'veterano' | 'eroe';
}
export const DEFAULT_PROFILE: ProfileSettings = { name: tr('Soldato'), faction: 'us', difficulty: 'veterano' };

export interface AudioSettings {
  musicVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
}

export const DEFAULT_AUDIO: AudioSettings = { musicVolume: 0.5, sfxVolume: 0.8, ambienceVolume: 0.6 };
export const DEFAULT_VIEW: ViewSettings = { fov: 78, aimFov: 55, speedFovKick: 3, cameraMotion: 0.75 };
export const DEFAULT_INPUT: InputSettings = { sensitivity: 0.0013, aimSensitivityMul: 1, invertY: false, aimAssist: 0.5 };

const KEY_MOVE = 'uf.movement';
const KEY_VIEW = 'uf.view';
const KEY_INPUT = 'uf.input';
const KEY_AUDIO = 'uf.audio';
const KEY_GRAPHICS = 'uf.graphics';
const KEY_PROFILE = 'uf.profile';

function load<T extends object>(key: string, defaults: T): T {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<T>;
    // Teniamo solo le chiavi che esistono ancora nei valori predefiniti.
    const out = { ...defaults };
    for (const k of Object.keys(defaults) as (keyof T)[]) if (k in saved) out[k] = saved[k] as T[keyof T];
    return out;
  } catch {
    return { ...defaults };
  }
}

const KEY_VERSION = 'uf.settingsVersion';

export function loadSettings() {
  const s = {
    movement: load<MovementParams>(KEY_MOVE, { ...DEFAULT_MOVEMENT }),
    view: load(KEY_VIEW, DEFAULT_VIEW),
    input: load(KEY_INPUT, DEFAULT_INPUT),
    audio: load(KEY_AUDIO, DEFAULT_AUDIO),
    graphics: load(KEY_GRAPHICS, DEFAULT_GRAPHICS),
    profile: load(KEY_PROFILE, DEFAULT_PROFILE),
  };
  // chi non ha scelto un nome si chiama «soldato», nella lingua di adesso
  if (s.profile.name === 'Soldato' || s.profile.name === 'Soldier') s.profile.name = tr('Soldato');
  // versione 2: sensibilità più bassa e campo visivo più naturale. Si aggiorna solo chi aveva
  // ancora i vecchi valori predefiniti (chi li aveva cambiati a mano li tiene).
  if (Number(localStorage.getItem(KEY_VERSION) ?? 1) < 2) {
    if (s.input.sensitivity === 0.0022) s.input.sensitivity = DEFAULT_INPUT.sensitivity;
    if (s.view.fov === 90) s.view.fov = DEFAULT_VIEW.fov;
    if (s.view.speedFovKick === 8) s.view.speedFovKick = DEFAULT_VIEW.speedFovKick;
    if (s.view.cameraMotion === 1) s.view.cameraMotion = DEFAULT_VIEW.cameraMotion;
    localStorage.setItem(KEY_VERSION, '2');
    saveSettings(s);
  }
  return s;
}

/** Salva tutte le impostazioni nel browser. */
export function saveSettings(s: ReturnType<typeof loadSettings>): void {
  localStorage.setItem(KEY_MOVE, JSON.stringify(s.movement));
  localStorage.setItem(KEY_VIEW, JSON.stringify(s.view));
  localStorage.setItem(KEY_INPUT, JSON.stringify(s.input));
  localStorage.setItem(KEY_AUDIO, JSON.stringify(s.audio));
  localStorage.setItem(KEY_GRAPHICS, JSON.stringify(s.graphics));
  localStorage.setItem(KEY_PROFILE, JSON.stringify(s.profile));
}

export function createTuningPanel(
  s: ReturnType<typeof loadSettings>,
  onMovementChange: () => void,
  onGraphicsChange?: () => void,
): GUI {
  const gui = new GUI({ title: 'Parametri sviluppatore (F1)', width: 320 });
  const save = () => saveSettings(s);
  gui.onChange(() => {
    save();
    onMovementChange();
  });

  const m = s.movement;
  const ground = gui.addFolder('Corsa');
  ground.add(m, 'runSpeed', 3, 16, 0.1).name('velocità corsa');
  ground.add(m, 'crouchSpeed', 1, 8, 0.1).name('velocità accovacciato');
  ground.add(m, 'aimSpeedMul', 0.2, 1, 0.05).name('molt. mirando');
  ground.add(m, 'groundAccel', 20, 300, 1).name('accelerazione');
  ground.add(m, 'groundFriction', 1, 20, 0.1).name('attrito');
  ground.add(m, 'stopSpeed', 0, 8, 0.1).name('velocità di arresto');

  const air = gui.addFolder('Salto e aria');
  air.add(m, 'jumpSpeed', 3, 14, 0.1).name('forza salto');
  air.add(m, 'gravity', 8, 50, 0.5).name('gravità');
  air.add(m, 'airAccel', 0, 200, 1).name('accelerazione in aria');
  air.add(m, 'airWishSpeed', 0.2, 10, 0.1).name('controllo in aria');
  air.add(m, 'autoHop').name('salto automatico tenendo premuto');
  air.add(m, 'jumpBufferTime', 0, 0.3, 0.01).name('buffer salto (s)');
  air.add(m, 'coyoteTime', 0, 0.3, 0.01).name('coyote time (s)');

  const slide = gui.addFolder('Scivolata');
  slide.add(m, 'slideMinSpeed', 0, 12, 0.1).name('velocità minima');
  slide.add(m, 'slideBoost', 0, 12, 0.1).name('spinta');
  slide.add(m, 'slideFriction', 0, 10, 0.05).name('attrito');
  slide.add(m, 'slideDuration', 0.1, 3, 0.05).name('durata (s)');
  slide.add(m, 'slideBoostCooldown', 0, 3, 0.05).name('recupero spinta (s)');
  slide.add(m, 'slideEndSpeed', 0, 8, 0.1).name('velocità di fine');
  slide.add(m, 'slideSteer', 0, 60, 1).name('sterzata');
  slide.add(m, 'maxHorizontalSpeed', 8, 50, 0.5).name('velocità massima assoluta');

  const body = gui.addFolder('Corpo').close();
  body.add(m, 'standEyeHeight', 1.2, 1.8, 0.01).name('occhi in piedi');
  body.add(m, 'crouchEyeHeight', 0.6, 1.1, 0.01).name('occhi accovacciato');
  body.add(m, 'stepHeight', 0, 0.8, 0.01).name('gradino massimo');
  body.add(m, 'maxSlopeDeg', 20, 70, 1).name('pendenza massima (°)');

  const view = gui.addFolder('Visuale e mouse');
  view.add(s.view, 'fov', 60, 120, 1).name('campo visivo');
  view.add(s.view, 'speedFovKick', 0, 20, 0.5).name('effetto velocità');
  view.add(s.input, 'sensitivity', 0.0003, 0.008, 0.0001).name('sensibilità');
  view.add(s.input, 'aimSensitivityMul', 0.3, 1.5, 0.05).name('sensibilità mirando (1 = come lo zoom)');
  view.add(s.input, 'invertY').name('inverti asse Y');

  const gfx = gui.addFolder('Grafica');
  gfx.add(s.graphics, 'preset', ['basso', 'medio', 'alto']).name('qualità').onChange(() => onGraphicsChange?.());

  const audio = gui.addFolder('Audio');
  audio.add(s.audio, 'musicVolume', 0, 1, 0.01).name('volume musica');
  audio.add(s.audio, 'sfxVolume', 0, 1, 0.01).name('volume effetti');
  audio.add(s.audio, 'ambienceVolume', 0, 1, 0.01).name('battaglia in sottofondo');

  gui.add(
    {
      reset: () => {
        Object.assign(s.movement, DEFAULT_MOVEMENT);
        Object.assign(s.view, DEFAULT_VIEW);
        Object.assign(s.input, DEFAULT_INPUT);
        Object.assign(s.audio, DEFAULT_AUDIO);
        Object.assign(s.graphics, DEFAULT_GRAPHICS);
        onGraphicsChange?.();
        gui.controllersRecursive().forEach((c) => c.updateDisplay());
        save();
        onMovementChange();
      },
    },
    'reset',
  ).name('↺ valori predefiniti');
  gui.add(
    {
      copy: () => {
        void navigator.clipboard?.writeText(JSON.stringify(s.movement, null, 2));
      },
    },
    'copy',
  ).name('📋 copia parametri movimento');

  gui.hide();
  return gui;
}
