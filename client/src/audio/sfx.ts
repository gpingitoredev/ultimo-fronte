/**
 * Effetti sonori sintetizzati con la Web Audio API (nessun file audio necessario).
 *
 * Sparo = 4 strati:
 *   schiocco (rumore acuto, pochi ms) + corpo (rumore filtrato) + botto (sinusoide che scende)
 *   + coda/eco (rumore cupo che si spegne lentamente, come in un paese tra le case).
 * I suoni degli spari vengono "pre-registrati" all'avvio (3 varianti per tipo) per non pesare durante il gioco.
 */
import type { SoundKind } from '@uf/shared';
import { loadSamples, type SampleSet } from './samples';

interface ShotProfile {
  crack: number; // volume dello schiocco
  body: number; // volume del corpo
  bodyHz: number; // frequenza del corpo
  bodyDecay: number;
  boom: number; // volume del botto
  boomHz: number;
  boomDecay: number;
  tail: number; // volume della coda
  tailDecay: number;
}

const PROFILES: Record<SoundKind, ShotProfile> = {
  pistol: { crack: 0.7, body: 0.8, bodyHz: 2600, bodyDecay: 0.07, boom: 0.5, boomHz: 140, boomDecay: 0.09, tail: 0.25, tailDecay: 0.7 },
  revolver: { crack: 0.9, body: 1.0, bodyHz: 1800, bodyDecay: 0.12, boom: 0.9, boomHz: 110, boomDecay: 0.16, tail: 0.4, tailDecay: 1.1 },
  smg: { crack: 0.6, body: 0.75, bodyHz: 2300, bodyDecay: 0.06, boom: 0.45, boomHz: 130, boomDecay: 0.07, tail: 0.22, tailDecay: 0.6 },
  rifle: { crack: 1.0, body: 0.9, bodyHz: 2000, bodyDecay: 0.09, boom: 0.8, boomHz: 95, boomDecay: 0.13, tail: 0.38, tailDecay: 1.1 },
  dmr: { crack: 1.1, body: 1.0, bodyHz: 1700, bodyDecay: 0.12, boom: 1.0, boomHz: 85, boomDecay: 0.18, tail: 0.5, tailDecay: 1.5 },
  shotgun: { crack: 0.8, body: 1.2, bodyHz: 1100, bodyDecay: 0.16, boom: 1.2, boomHz: 70, boomDecay: 0.22, tail: 0.55, tailDecay: 1.4 },
  sniper: { crack: 1.3, body: 1.1, bodyHz: 1500, bodyDecay: 0.14, boom: 1.25, boomHz: 70, boomDecay: 0.25, tail: 0.65, tailDecay: 2.2 },
};

const RATE = 44100;

function noiseBuffer(ctx: BaseAudioContext, seconds: number, seed: number): AudioBuffer {
  const b = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
  const d = b.getChannelData(0);
  let s = seed >>> 0 || 1;
  for (let i = 0; i < d.length; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    d[i] = ((s >>> 0) / 4294967296) * 2 - 1;
  }
  return b;
}

async function renderShot(p: ShotProfile, seed: number): Promise<AudioBuffer> {
  const dur = p.tailDecay + 0.3;
  const ctx = new OfflineAudioContext(1, Math.ceil(dur * RATE), RATE);
  const noise = noiseBuffer(ctx, dur, seed);
  const out = ctx.createGain();
  // saturazione morbida: rende lo sparo più "pieno"
  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const x = (i / 1023) * 2 - 1;
    curve[i] = Math.tanh(x * 2.2) / Math.tanh(2.2);
  }
  shaper.curve = curve;
  out.connect(shaper).connect(ctx.destination);
  const env = (g: GainNode, peak: number, decay: number, attack = 0.0008) => {
    g.gain.setValueAtTime(0, 0);
    g.gain.linearRampToValueAtTime(peak, attack);
    g.gain.exponentialRampToValueAtTime(0.0008, attack + decay * 5);
  };
  // schiocco
  {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3000;
    const g = ctx.createGain();
    env(g, p.crack, 0.006);
    src.connect(hp).connect(g).connect(out);
    src.start(0);
  }
  // corpo
  {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.9 + (seed % 7) * 0.03;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(p.bodyHz * 2, 0);
    lp.frequency.exponentialRampToValueAtTime(p.bodyHz * 0.35, p.bodyDecay * 3);
    lp.Q.value = 0.7;
    const g = ctx.createGain();
    env(g, p.body, p.bodyDecay, 0.001);
    src.connect(lp).connect(g).connect(out);
    src.start(0);
  }
  // botto
  {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(p.boomHz * 1.8, 0);
    osc.frequency.exponentialRampToValueAtTime(p.boomHz * 0.45, p.boomDecay * 2.5);
    const g = ctx.createGain();
    env(g, p.boom, p.boomDecay, 0.002);
    osc.connect(g).connect(out);
    osc.start(0);
    osc.stop(dur);
  }
  // coda / eco tra le case
  {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.5;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, 0);
    g.gain.linearRampToValueAtTime(p.tail, 0.03);
    g.gain.exponentialRampToValueAtTime(0.0005, p.tailDecay);
    src.connect(lp).connect(g).connect(out);
    src.start(0.01);
    // eco ritardata
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.16 + (seed % 5) * 0.03;
    const dg = ctx.createGain();
    dg.gain.value = 0.35;
    g.connect(delay).connect(dg).connect(out);
  }
  return ctx.startRendering();
}

/**
 * Come si costruisce lo sparo di ogni tipo con i campioni reali:
 * quale campione, a che velocità (pitch: più basso = arma più grossa) e quanto strato sintetico aggiungere.
 */
const HYBRID: Record<SoundKind, { sample: 'pistol' | 'smg'; rate: number; sampleVol: number; tail: number; tailRate: number; synthVol: number }> = {
  pistol: { sample: 'pistol', rate: 1.0, sampleVol: 1.0, tail: 0, tailRate: 1, synthVol: 0.08 },
  revolver: { sample: 'pistol', rate: 0.86, sampleVol: 1.0, tail: 0.35, tailRate: 0.85, synthVol: 0.2 },
  smg: { sample: 'smg', rate: 1.0, sampleVol: 1.0, tail: 0.18, tailRate: 1.0, synthVol: 0.1 },
  rifle: { sample: 'smg', rate: 0.86, sampleVol: 1.0, tail: 0.32, tailRate: 0.85, synthVol: 0.25 },
  dmr: { sample: 'pistol', rate: 0.76, sampleVol: 0.95, tail: 0.55, tailRate: 0.75, synthVol: 0.3 },
  shotgun: { sample: 'pistol', rate: 0.62, sampleVol: 0.95, tail: 0.6, tailRate: 0.65, synthVol: 0.45 },
  sniper: { sample: 'pistol', rate: 0.6, sampleVol: 0.95, tail: 0.85, tailRate: 0.6, synthVol: 0.45 },
};

export type StepSurface = 'water' | 'concrete' | 'sand' | 'dirt' | 'wood';

export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private ambBus!: GainNode;
  private reverb!: ConvolverNode;
  private shots = new Map<SoundKind, AudioBuffer[]>();
  private samples: SampleSet | null = null;
  private noise!: AudioBuffer;
  ready = false;
  private scrape: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private wind: GainNode | null = null;
  private surf: GainNode | null = null;
  private nextBattle = 2;
  /** 0..1: quanto è vicino il mare (per la risacca) */
  seaNear = 0;

  constructor(private readonly settings: { sfxVolume: number; ambienceVolume?: number }) {
    const unlock = () => {
      void this.init();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  private async init(): Promise<void> {
    if (this.ctx) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    // compressore "dolce": evita che le raffiche saturino senza schiacciare il colpo
    comp.threshold.value = -8;
    comp.knee.value = 6;
    comp.ratio.value = 6;
    comp.attack.value = 0.002;
    comp.release.value = 0.12;
    this.master = ctx.createGain();
    this.master.connect(comp).connect(ctx.destination);
    this.noise = noiseBuffer(ctx, 2, 99);
    // riverbero "all'aperto" per i suoni lontani (risposta all'impulso generata)
    this.reverb = ctx.createConvolver();
    const ir = ctx.createBuffer(2, ctx.sampleRate * 2.6, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2) * (i < 300 ? i / 300 : 1);
    }
    this.reverb.buffer = ir;
    const revGain = ctx.createGain();
    revGain.gain.value = 0.5;
    this.reverb.connect(revGain).connect(this.master);
    this.ambBus = ctx.createGain();
    this.ambBus.connect(this.master);
    this.samples = await loadSamples(ctx);
    this.startAmbience();
    const kinds = Object.keys(PROFILES) as SoundKind[];
    await Promise.all(
      kinds.map(async (k, i) => {
        const v = await Promise.all([1, 2, 3].map((s) => renderShot(PROFILES[k], i * 31 + s * 7)));
        this.shots.set(k, v);
      }),
    );
    this.ready = true;
  }

  private out(volume: number, pan = 0): AudioNode | null {
    if (!this.ctx || !this.ready) return null;
    this.master.gain.value = this.settings.sfxVolume;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    if (pan !== 0) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p).connect(this.master);
    } else {
      g.connect(this.master);
    }
    return g;
  }

  // ------------------------------------------------------------ audio nello spazio

  /** Posizione e orientamento di chi ascolta (la telecamera): da chiamare a ogni fotogramma. */
  setListener(pos: { x: number; y: number; z: number }, fwd: { x: number; y: number; z: number }, up: { x: number; y: number; z: number }): void {
    this.listenerPos = { ...pos };
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(pos.x, t, 0.01);
      l.positionY.setTargetAtTime(pos.y, t, 0.01);
      l.positionZ.setTargetAtTime(pos.z, t, 0.01);
      l.forwardX.setTargetAtTime(fwd.x, t, 0.01);
      l.forwardY.setTargetAtTime(fwd.y, t, 0.01);
      l.forwardZ.setTargetAtTime(fwd.z, t, 0.01);
      l.upX.setTargetAtTime(up.x, t, 0.01);
      l.upY.setTargetAtTime(up.y, t, 0.01);
      l.upZ.setTargetAtTime(up.z, t, 0.01);
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
  }

  private listenerPos = { x: 0, y: 0, z: 0 };

  /** Distanza da chi ascolta. */
  distanceTo(p: { x: number; y: number; z: number }): number {
    const l = this.listenerPos;
    return Math.hypot(p.x - l.x, p.y - l.y, p.z - l.z);
  }

  /**
   * Uscita "nello spazio": il suono arriva dalla sua posizione (HRTF: si capisce anche se è
   * davanti, dietro, sopra). L'attenuazione con la distanza la decide chi chiama, così ogni
   * suono può avere la sua (uno sparo si sente lontano, un passo no).
   */
  private out3d(volume: number, p: { x: number; y: number; z: number }): AudioNode | null {
    if (!this.ctx || !this.ready) return null;
    this.master.gain.value = this.settings.sfxVolume;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    const pan = this.ctx.createPanner();
    pan.panningModel = 'HRTF';
    pan.distanceModel = 'linear';
    pan.refDistance = 1;
    pan.maxDistance = 10000;
    pan.rolloffFactor = 0; // attenuazione gestita a mano
    if (pan.positionX) {
      pan.positionX.value = p.x;
      pan.positionY.value = p.y;
      pan.positionZ.value = p.z;
    } else pan.setPosition(p.x, p.y, p.z);
    g.connect(pan).connect(this.master);
    return g;
  }

  /**
   * Sparo di qualcun altro, dal punto in cui avviene. Arriva in ritardo (velocità del suono),
   * vicino è secco e pieno, lontano diventa cupo e con l'eco.
   */
  shotAt(kind: SoundKind, pitch: number, volume: number, at: { x: number; y: number; z: number }): void {
    if (!this.ctx || !this.ready) return;
    const ctx = this.ctx;
    const d = this.distanceTo(at);
    const delay = d / 343;
    const h = HYBRID[kind];
    const pool = this.samples?.[h.sample] ?? [];
    const loud = kind === 'sniper' || kind === 'dmr' || kind === 'shotgun' ? 1.25 : kind === 'pistol' || kind === 'smg' ? 0.85 : 1;
    const att = (1 / (1 + d / 18)) * loud;
    const out = this.out3d(volume * 0.75 * att, at);
    if (!out) return;
    const t = ctx.currentTime + delay;
    const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)]!;
    const buf = pool.length ? pick(pool) : this.shots.get(kind)?.[0];
    if (!buf) return;
    const vary = pitch * (0.95 + Math.random() * 0.1);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = h.rate * vary * (d > 80 ? 0.92 : 1);
    // l'aria si "mangia" gli acuti con la distanza
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.max(700, 16000 / (1 + d / 25));
    src.connect(lp).connect(out);
    // eco: sempre più presente con la distanza
    const wet = ctx.createGain();
    wet.gain.value = Math.min(0.9, 0.12 + d / 120);
    lp.connect(wet).connect(this.reverb);
    // corpo sintetico per i calibri grossi da vicino
    if (h.synthVol > 0 && d < 60) {
      const syn = ctx.createBufferSource();
      syn.buffer = pick(this.shots.get(kind) ?? [buf]);
      syn.playbackRate.value = vary;
      const sg = ctx.createGain();
      sg.gain.value = h.synthVol * 0.8;
      const sl = ctx.createBiquadFilter();
      sl.type = 'lowpass';
      sl.frequency.value = 900;
      syn.connect(sl).connect(sg).connect(out);
      syn.start(t);
    }
    src.start(t);
  }

  /** Proiettile che passa vicino alla testa: lo "schiocco" supersonico e il fruscio. */
  flyby(at: { x: number; y: number; z: number }, closeness: number): void {
    if (!this.ctx || !this.ready) return;
    const ctx = this.ctx;
    const out = this.out3d(0.55 * closeness, at);
    if (!out) return;
    const t = ctx.currentTime;
    // schiocco: rumore acutissimo, brevissimo
    const crack = ctx.createBufferSource();
    crack.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2500;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0, t);
    cg.gain.linearRampToValueAtTime(1, t + 0.0015);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    crack.connect(hp).connect(cg).connect(out);
    crack.start(t, Math.random(), 0.08);
    // fruscio che sale e scende
    const w = ctx.createBufferSource();
    w.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2;
    bp.frequency.setValueAtTime(1800, t);
    bp.frequency.exponentialRampToValueAtTime(700, t + 0.18);
    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0, t);
    wg.gain.linearRampToValueAtTime(0.35, t + 0.03);
    wg.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    w.connect(bp).connect(wg).connect(out);
    w.start(t, Math.random(), 0.25);
  }

  /** Passo di un altro soldato (con la superficie giusta). */
  stepAt(surface: StepSurface, at: { x: number; y: number; z: number }, volume: number): void {
    if (!this.ctx || !this.samples) return;
    const d = this.distanceTo(at);
    if (d > 40) return;
    if (surface === 'water') {
      this.splash(this.out3d(volume * (1 - d / 40) ** 1.6, at));
      return;
    }
    const s = this.samples;
    const pool = surface === 'sand' ? s.stepSand : surface === 'dirt' ? (s.stepDirt.length ? s.stepDirt : s.stepSand) : s.stepConcrete;
    if (!pool.length) return;
    // i passi si spengono in fretta: oltre i 25-30 m quasi non si sentono
    const att = Math.max(0, 1 - d / 40) ** 1.6;
    const out = this.out3d(volume * 0.9 * att, at);
    if (!out) return;
    const src = this.ctx.createBufferSource();
    src.buffer = pool[Math.floor(Math.random() * pool.length)]!;
    src.playbackRate.value = (surface === 'wood' ? 0.85 : 1) * (0.9 + Math.random() * 0.2);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.max(1200, 9000 - d * 220);
    src.connect(lp).connect(out);
    src.start();
  }

  /** Ricarica o armamento di un altro soldato (si sente solo da vicino: utile per capire che è scarico). */
  reloadAt(at: { x: number; y: number; z: number }): void {
    const c = this.samples?.cock ?? [];
    if (!this.ctx || !c.length) return;
    const d = this.distanceTo(at);
    if (d > 22) return;
    const out = this.out3d(0.6 * (1 - d / 22), at);
    if (!out) return;
    const t = this.ctx.currentTime;
    c.slice(0, 2).forEach((buf, i) => {
      const src = this.ctx!.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 1.1;
      src.connect(out);
      src.start(t + 0.5 + i * 0.9);
    });
  }

  /** Impatto vicino nello spazio. */
  impactAt(surface: string, at: { x: number; y: number; z: number }): void {
    const d = this.distanceTo(at);
    if (d > 45) return;
    this.impact(surface, d);
  }

  /** Sparo. `distance` in metri (0 = il nostro). */
  shot(kind: SoundKind, pitch: number, volume: number, distance = 0, pan = 0): void {
    const list = this.shots.get(kind);
    if (!list || !this.ctx) return;
    const att = 1 / (1 + distance / 25);
    const out = this.out(volume * 0.6 * att, pan);
    if (!out) return;
    const ctx = this.ctx;
    const far = distance > 30;
    const dest = (node: AudioNode) => {
      if (far) {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = Math.max(500, 6000 - distance * 40);
        node.connect(lp).connect(out);
        lp.connect(this.reverb);
      } else node.connect(out);
    };
    const h = HYBRID[kind];
    const samplePool = this.samples?.[h.sample] ?? [];
    const vary = pitch * (0.96 + Math.random() * 0.08) * (distance > 60 ? 0.9 : 1);
    const layer = (buf: AudioBuffer, rate: number, vol: number, lowpass = 0) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      const g = ctx.createGain();
      g.gain.value = vol;
      if (lowpass) {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = lowpass;
        src.connect(lp).connect(g);
      } else src.connect(g);
      dest(g);
      src.start();
    };
    const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)]!;
    // 1: il colpo reale  2: la coda d'eco reale (fucili)  3: un poco di botto sintetico per i bassi
    if (samplePool.length) {
      layer(pick(samplePool), h.rate * vary, h.sampleVol);
      const tails = this.samples?.tail ?? [];
      if (h.tail > 0 && tails.length) layer(pick(tails), h.tailRate * vary, h.tail, 2600);
      if (h.synthVol > 0) layer(pick(list), vary, h.synthVol, 900);
    } else {
      layer(pick(list), vary, 1);
    }
  }

  /** Acqua spostata dallo scarpone e ricaduta delle gocce. */
  private splash(out: AudioNode | null): void {
    if (!this.ctx || !out) return;
    const ctx = this.ctx;
    for (const [delay, hz, duration, gain] of [[0, 530, .19, 1.2], [.043, 2750, .28, .42], [.113, 4900, .16, .19]]) {
      const t = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(hz * (.86 + Math.random() * .28), t);
      filter.frequency.exponentialRampToValueAtTime(hz * .46, t + duration);
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0, t);
      envelope.gain.linearRampToValueAtTime(gain, t + .017);
      envelope.gain.exponentialRampToValueAtTime(.001, t + duration);
      src.connect(filter).connect(envelope).connect(out);
      src.start(t, Math.random(), duration);
    }
  }

  /** Passo. */
  step(surface: StepSurface, volume: number): void {
    if (surface === 'water') {
      this.splash(this.out(volume));
      return;
    }
    if (!this.ctx || !this.samples) return;
    const s = this.samples;
    const pool = surface === 'sand' ? s.stepSand : surface === 'dirt' ? (s.stepDirt.length ? s.stepDirt : s.stepSand) : s.stepConcrete;
    const out = this.out(volume * 0.8);
    if (!out || !pool.length) {
      this.tick(surface === 'sand' ? 400 : 900, 0.06, volume * 0.4, 0, 1, 'lowpass');
      return;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = pool[Math.floor(Math.random() * pool.length)]!;
    src.playbackRate.value = (surface === 'wood' ? 0.85 : 1) * (0.92 + Math.random() * 0.16);
    src.connect(out);
    src.start();
  }

  /** Atterraggio dopo un salto. */
  land(surface: StepSurface, strength: number): void {
    this.step(surface, Math.min(1.2, 0.6 + strength * 0.08));
    this.tone(90, 0.12, Math.min(0.5, 0.1 + strength * 0.03), 0, 'sine', 45);
  }

  /** Strusciata della scivolata (si accende e si spegne). */
  setSliding(on: boolean, speed: number, surface: StepSurface): void {
    if (!this.ctx || !this.ready) return;
    const ctx = this.ctx;
    if (on && !this.scrape) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = surface === 'sand' ? 700 : 1500;
      f.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(f).connect(gain).connect(this.master);
      src.start();
      this.scrape = { src, gain };
    }
    if (this.scrape) {
      const target = on ? Math.min(0.35, speed * 0.025) : 0;
      this.scrape.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.05);
      if (!on) {
        const sc = this.scrape;
        this.scrape = null;
        sc.src.stop(ctx.currentTime + 0.3);
      }
    }
  }

  // ------------------------------------------------------------ battaglia in sottofondo

  private startAmbience(): void {
    const ctx = this.ctx!;
    const loopNoise = (freq: number, q: number, type: BiquadFilterType): GainNode => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      src.playbackRate.value = 0.5;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.ambBus);
      src.start();
      return g;
    };
    this.wind = loopNoise(500, 0.4, 'bandpass');
    this.surf = loopNoise(350, 0.3, 'lowpass');
  }

  /** Da chiamare a ogni fotogramma: vento, mare, spari e cannonate lontane a caso. */
  updateAmbience(dt: number, active: boolean): void {
    if (!this.ctx || !this.ready || !this.wind || !this.surf) return;
    const t = this.ctx.currentTime;
    const vol = (this.settings.ambienceVolume ?? 0.6) * (active ? 1 : 0.4);
    this.ambBus.gain.setTargetAtTime(vol, t, 0.5);
    this.wind.gain.setTargetAtTime(0.05 + 0.04 * Math.sin(t * 0.13) + 0.02 * Math.sin(t * 0.71), t, 0.3);
    // la risacca "respira": onde ogni 6-7 secondi
    const swell = 0.5 + 0.5 * Math.sin(t * 0.95);
    this.surf.gain.setTargetAtTime(this.seaNear * (0.06 + 0.12 * swell * swell), t, 0.4);
    if (!active) return;
    this.nextBattle -= dt;
    if (this.nextBattle > 0) return;
    this.nextBattle = 0.8 + Math.random() * 3.5;
    const r = Math.random();
    const pan = Math.random() * 2 - 1;
    const dist = 250 + Math.random() * 900;
    if (r < 0.45) {
      // colpi di fucile lontani, a volte due o tre
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) this.later(i * (0.25 + Math.random() * 0.5), () => this.distant(Math.random() < 0.5 ? 'rifle' : 'dmr', dist, pan));
    } else if (r < 0.8) {
      // raffica di mitragliatrice
      const n = 6 + Math.floor(Math.random() * 12);
      const rate = 0.06 + Math.random() * 0.03;
      for (let i = 0; i < n; i++) this.later(i * rate, () => this.distant('smg', dist * 0.8, pan, 0.75));
    } else {
      this.artillery(dist * 1.5, pan);
    }
  }

  private later(sec: number, fn: () => void): void {
    setTimeout(fn, sec * 1000);
  }

  private distant(kind: SoundKind, dist: number, pan: number, rate = 1): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const h = HYBRID[kind];
    const pool = this.samples?.[h.sample] ?? [];
    const buf = pool.length ? pool[Math.floor(Math.random() * pool.length)]! : this.shots.get(kind)?.[0];
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = h.rate * rate * (0.85 + Math.random() * 0.1);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.max(350, 2500 - dist * 1.5);
    const g = ctx.createGain();
    g.gain.value = Math.min(0.35, 60 / dist);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(lp).connect(g).connect(p);
    p.connect(this.ambBus);
    p.connect(this.reverb);
    src.start();
  }

  private artillery(dist: number, pan: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.25;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 180;
    const g = ctx.createGain();
    const v = Math.min(0.6, 400 / dist);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.8);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(55, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 1.5);
    const og = ctx.createGain();
    og.gain.setValueAtTime(v * 0.8, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(lp).connect(g).connect(p);
    o.connect(og).connect(p);
    p.connect(this.ambBus);
    p.connect(this.reverb);
    src.start(t, Math.random(), 3);
    o.start(t);
    o.stop(t + 2);
  }

  /** Rumore breve filtrato: la base di tutti i rumori meccanici. */
  private tick(freq: number, dur: number, vol: number, delay = 0, q = 4, type: BiquadFilterType = 'bandpass'): void {
    if (!this.ctx) return;
    const out = this.out(vol);
    if (!out) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }

  private tone(freq: number, dur: number, vol: number, delay = 0, type: OscillatorType = 'sine', endFreq?: number): void {
    if (!this.ctx) return;
    const out = this.out(vol);
    if (!out) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  dryFire(): void {
    this.tick(3500, 0.03, 0.5);
  }
  /** Caricatore fuori: il primo scatto metallico del tuo campione, più acuto e corto, e lo strappo. */
  magOut(): void {
    const c = this.samples?.cock ?? [];
    if (c.length) {
      this.playSample(c[0]!, 1.45, 0.5);
      this.tick(900, 0.08, 0.3, 0.05);
      return;
    }
    this.tick(1800, 0.05, 0.6);
    this.tick(900, 0.08, 0.4, 0.06);
  }
  /** Caricatore dentro: colpo secco (secondo scatto del campione, più grave) e aggancio. */
  magIn(): void {
    const c = this.samples?.cock ?? [];
    if (c.length) {
      this.playSample(c[Math.min(1, c.length - 1)]!, 1.25, 0.75);
      this.tick(2600, 0.03, 0.35, 0.03);
      return;
    }
    this.tick(1200, 0.06, 0.9);
    this.tick(2600, 0.03, 0.5, 0.02);
  }
  private playSample(buf: AudioBuffer, rate: number, vol: number, delay = 0): void {
    if (!this.ctx) return;
    const out = this.out(vol);
    if (!out) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    src.connect(out);
    src.start(this.ctx.currentTime + delay);
  }
  /** Arma armata (carrello / leva). */
  charge(): void {
    const c = this.samples?.cock ?? [];
    if (c.length) {
      this.playSample(c[0]!, 1.05, 0.8);
      if (c[1]) this.playSample(c[1], 1.05, 0.8, 0.14);
      return;
    }
    this.tick(1500, 0.06, 0.7);
    this.tick(2200, 0.05, 0.7, 0.12);
  }
  bolt(): void {
    const c = this.samples?.cock ?? [];
    if (c.length) {
      this.playSample(c[0]!, 0.78, 0.9);
      this.playSample(c[Math.min(1, c.length - 1)]!, 0.75, 0.9, 0.3);
      return;
    }
    this.tick(1300, 0.07, 0.6);
    this.tick(900, 0.06, 0.5, 0.15);
    this.tick(1800, 0.05, 0.7, 0.32);
  }
  pump(): void {
    this.tick(700, 0.12, 0.8, 0, 2);
    this.tick(1100, 0.1, 0.8, 0.16, 2);
  }
  shellIn(): void {
    this.tick(1600, 0.06, 0.6);
    this.tick(800, 0.05, 0.4, 0.04);
  }
  draw(): void {
    this.tick(2500, 0.12, 0.25, 0, 1, 'highpass');
    this.tick(1400, 0.04, 0.4, 0.15);
  }
  shellDrop(): void {
    const f = 3800 + Math.random() * 1600;
    this.tone(f, 0.08, 0.05);
    this.tone(f * 1.31, 0.06, 0.035, 0.07);
  }
  impact(surface: string, distance: number): void {
    const v = 0.5 / (1 + distance / 10);
    if (surface === 'metal') {
      this.tone(2400 + Math.random() * 800, 0.25, v * 0.5, 0, 'triangle');
      this.tick(4000, 0.04, v);
    } else if (surface === 'wood') {
      this.tick(500, 0.06, v * 1.3, 0, 3);
    } else if (surface === 'dirt' || surface === 'sand') {
      this.tick(300, 0.07, v, 0, 1, 'lowpass');
    } else {
      this.tick(1800, 0.05, v);
      this.tick(600, 0.05, v * 0.8, 0.005, 2);
    }
  }
  /**
   * Colpo a segno: "tic" metallico (scatto del campione dell'otturatore, acutissimo) più parziali
   * metalliche non armoniche, come un colpo su una piastra. Alla testa è più acuto e squillante;
   * l'eliminazione aggiunge un secondo rintocco e un tonfo.
   */
  hit(head: boolean, kill: boolean): void {
    if (!this.ready) return;
    // forte e acuto: deve sentirsi sopra la raffica dei propri spari
    const c = this.samples?.cock ?? [];
    if (c.length) this.playSample(c[0]!, head ? 2.9 : 2.4, head ? 0.85 : 0.7);
    const f = head ? 3300 : 2500;
    // parziali di una piastra metallica (rapporti non interi)
    this.tone(f, head ? 0.16 : 0.09, 0.34, 0, 'triangle');
    this.tone(f * 1.48, head ? 0.12 : 0.06, 0.2, 0, 'sine');
    this.tone(f * 2.76, 0.05, 0.14, 0, 'sine');
    this.tick(6500, 0.025, 0.55, 0, 3);
    // colpo "secco" sul corpo
    this.tick(900, 0.05, 0.4, 0, 1.2, 'lowpass');
    if (kill) {
      this.tone(f * 1.25, 0.26, 0.32, 0.07, 'triangle');
      this.tone(f * 1.25 * 1.48, 0.18, 0.16, 0.07, 'sine');
      this.tone(110, 0.18, 0.4, 0.02, 'sine', 60);
    }
  }

  /** Colpito: botto sordo e un "fischio" breve. */
  hurt(strength: number): void {
    const v = Math.min(1, 0.35 + strength / 60);
    this.tick(140, 0.16, 0.7 * v, 0, 0.8, 'lowpass');
    this.tone(70, 0.22, 0.35 * v, 0, 'sine', 45);
  }

  /** Caricatore quasi vuoto: tic metallico, più acuto quando restano pochissimi colpi. */
  lowAmmo(frac: number): void {
    this.tone(2200 + (1 - frac) * 900, 0.05, 0.09, 0.03, 'triangle');
  }

  // ------------------------------------------------------------ interfaccia

  /** Passaggio del mouse su un pulsante: tic leggero e secco. */
  uiHover(): void {
    if (!this.ready) return;
    this.tick(3200, 0.025, 0.07, 0, 6);
  }

  /** Clic: lo scatto metallico del tuo campione d'otturatore, corto e acuto, più un tocco grave. */
  uiClick(): void {
    if (!this.ready) return;
    const c = this.samples?.cock ?? [];
    if (c.length) this.playSample(c[0]!, 1.9, 0.28);
    else this.tick(2200, 0.04, 0.3);
    this.tone(180, 0.06, 0.12, 0, 'sine', 120);
  }

  /** Indietro / chiudi: scatto più grave. */
  uiBack(): void {
    if (!this.ready) return;
    const c = this.samples?.cock ?? [];
    if (c.length) this.playSample(c[Math.min(1, c.length - 1)]!, 1.5, 0.22);
    else this.tick(1200, 0.05, 0.25);
  }

  /** Avvio della partita: l'arma viene armata (tutto il campione, a velocità normale). */
  uiStart(): void {
    if (!this.ready) return;
    const c = this.samples?.cock ?? [];
    if (c.length) {
      this.playSample(c[0]!, 1.0, 0.7);
      if (c[1]) this.playSample(c[1], 1.0, 0.7, 0.16);
    } else this.charge();
  }

  /** Avviso della zona (la zona inizia a stringersi). */
  zoneAlarm(): void {
    this.tone(660, 0.16, 0.12, 0, 'triangle');
    this.tone(520, 0.22, 0.12, 0.2, 'triangle');
  }

}
