/**
 * Effetti sonori: spari, meccanica delle armi, colpi a segno, impatti, passi e clic sono
 * REGISTRAZIONI (il banco dei suoni, vedi samples.ts). Un colpo = un campione intero, dall'inizio.
 * Di generato restano solo i fruscii naturali: vento, mare, schizzi, scivolata, aria del proiettile.
 */
import type { SoundKind } from '@uf/shared';
import { loadBank, type Bank } from './samples';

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

export type StepSurface = 'water' | 'concrete' | 'sand' | 'dirt' | 'wood';

const stepClip = (s: StepSurface) => (s === 'sand' ? 'step_sand' : s === 'dirt' ? 'step_dirt' : 'step_concrete');

export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  /** filtro sul suono di tutto il gioco: sott'acqua si chiude */
  private water!: BiquadFilterNode;
  private ambBus!: GainNode;
  private reverb!: ConvolverNode;
  private bank: Bank = new Map();
  private readonly lastClip = new Map<string, number>();
  /** coda del nostro ultimo sparo: si abbassa quando parte il successivo, così la raffica resta netta */
  private lastShot: GainNode | null = null;
  private noise!: AudioBuffer;
  ready = false;
  private scrape: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private wind: GainNode | null = null;
  private surf: GainNode | null = null;
  private nextBattle = 2;
  /** 0..1: quanto è vicino il mare (per la risacca) */
  seaNear = 0;
  /** spari e cannonate in lontananza (in Quattroventi non c'è nessun fronte) */
  distantBattle = true;
  /** 0..1: raffiche più forti (quota, burrasca) */
  gusts = 0;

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
    this.water = ctx.createBiquadFilter();
    this.water.type = 'lowpass';
    this.water.frequency.value = 20000;
    this.master.connect(this.water).connect(comp).connect(ctx.destination);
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
    try {
      this.bank = await loadBank(ctx);
    } catch (e) {
      console.warn('Suoni non caricati', e);
    }
    this.startAmbience();
    this.ready = true;
  }

  /** Un campione a caso tra le varianti, mai due volte di fila lo stesso. */
  private clip(name: string): AudioBuffer | null {
    const list = this.bank.get(name);
    if (!list?.length) return null;
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === this.lastClip.get(name)) i = (i + 1) % list.length;
    this.lastClip.set(name, i);
    return list[i]!;
  }

  /** Suona un campione del banco. */
  private play(name: string, volume: number, rate = 1, delay = 0): void {
    const buf = this.clip(name);
    const out = buf && this.out(volume);
    if (!out) return;
    const src = this.ctx!.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    src.connect(out);
    src.start(this.ctx!.currentTime + delay);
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
    const loud = kind === 'sniper' || kind === 'dmr' || kind === 'shotgun' ? 1.25 : kind === 'pistol' || kind === 'smg' ? 0.85 : 1;
    const att = (1 / (1 + d / 18)) * loud;
    const out = this.out3d(volume * 0.75 * att, at);
    if (!out) return;
    const t = ctx.currentTime + delay;
    const buf = this.clip(kind);
    if (!buf) return;
    const vary = pitch * (0.96 + Math.random() * 0.08);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = vary * (d > 80 ? 0.92 : 1);
    // l'aria si "mangia" gli acuti con la distanza
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.max(700, 16000 / (1 + d / 25));
    src.connect(lp).connect(out);
    // eco: sempre più presente con la distanza
    const wet = ctx.createGain();
    wet.gain.value = Math.min(0.9, 0.12 + d / 120);
    lp.connect(wet).connect(this.reverb);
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
    if (!this.ctx) return;
    const d = this.distanceTo(at);
    if (d > 40) return;
    if (surface === 'water') {
      this.splash(this.out3d(volume * (1 - d / 40) ** 1.6, at));
      return;
    }
    const buf = this.clip(stepClip(surface));
    if (!buf) return;
    // i passi si spengono in fretta: oltre i 25-30 m quasi non si sentono
    const att = Math.max(0, 1 - d / 40) ** 1.6;
    const out = this.out3d(volume * 0.9 * att, at);
    if (!out) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (surface === 'wood' ? 0.85 : 1) * (0.9 + Math.random() * 0.2);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.max(1200, 9000 - d * 220);
    src.connect(lp).connect(out);
    src.start();
  }

  /** Ricarica o armamento di un altro soldato (si sente solo da vicino: utile per capire che è scarico). */
  reloadAt(at: { x: number; y: number; z: number }): void {
    if (!this.ctx) return;
    const d = this.distanceTo(at);
    if (d > 22) return;
    const out = this.out3d(0.6 * (1 - d / 22), at);
    if (!out) return;
    ['mag_out', 'mag_in', 'charge'].forEach((name, i) => {
      const src = this.ctx!.createBufferSource();
      src.buffer = this.clip(name);
      src.connect(out);
      src.start(this.ctx!.currentTime + 0.3 + i * 0.65);
    });
  }

  /** Impatto vicino nello spazio. */
  impactAt(surface: string, at: { x: number; y: number; z: number }): void {
    const d = this.distanceTo(at);
    if (d > 45) return;
    this.impact(surface, d);
  }

  /** Il nostro sparo: un colpo registrato intero, subito, a ogni pressione del grilletto. */
  shot(kind: SoundKind, pitch: number, volume: number): void {
    const buf = this.clip(kind);
    const out = buf && this.out(volume * 0.75);
    if (!out) return;
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = pitch * (0.98 + Math.random() * 0.04);
    src.connect(g).connect(out);
    this.lastShot?.gain.setTargetAtTime(0.35, ctx.currentTime, 0.04);
    this.lastShot = g;
    src.start();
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

  /** Sott'acqua i suoni sono ovattati. */
  underwater(on: boolean): void {
    if (!this.ctx || !this.ready) return;
    this.water.frequency.setTargetAtTime(on ? 320 : 20000, this.ctx.currentTime, on ? 0.04 : 0.12);
  }

  /** Scoppio: gli spari più grossi rallentati, sovrapposti. `size` 1 = carica sul muro, 0.4 = granata in acqua. */
  blast(at: { x: number; y: number; z: number }, size: number): void {
    const dist = this.distanceTo(at), vol = size * Math.min(1, 14 / Math.max(6, dist));
    for (const [name, rate, gain, hz] of [['shotgun', 0.42, 1.6, 5000], ['sniper', 0.3, 2.2, 900], ['rifle', 0.5, 0.8, 8000]] as const) {
      const buf = this.clip(name), out = buf && this.out3d(gain * vol, at);
      if (!out) continue;
      const src = this.ctx!.createBufferSource(), lp = this.ctx!.createBiquadFilter();
      src.buffer = buf;
      src.playbackRate.value = rate * (0.95 + Math.random() * 0.1);
      lp.type = 'lowpass';
      lp.frequency.value = Math.max(300, hz - dist * 20);
      src.connect(lp).connect(out);
      src.start(this.ctx!.currentTime + Math.min(1, dist / 343));
    }
  }

  /** Folata: fruscio d'aria che sale e si allontana (i soffi di Quattroventi). `hot`: sfrigolio della lava. */
  gust(at: { x: number; y: number; z: number }, volume: number, hot = false): void {
    const d = this.distanceTo(at);
    if (d > 60 || !this.ctx || !this.ready) return;
    const out = this.out3d(volume * Math.min(1, 7 / Math.max(3, d)), at);
    if (!out) return;
    const ctx = this.ctx, t = ctx.currentTime, len = hot ? 0.5 : 0.95;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise;
    f.type = hot ? 'highpass' : 'bandpass';
    f.Q.value = 0.9;
    f.frequency.setValueAtTime(hot ? 2600 : 240, t);
    f.frequency.exponentialRampToValueAtTime(hot ? 5200 : 1500, t + len * 0.35);
    f.frequency.exponentialRampToValueAtTime(hot ? 3000 : 380, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + 0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random());
    src.stop(t + len);
  }

  splashAt(at: { x: number; y: number; z: number }, volume: number): void {
    const d = this.distanceTo(at);
    if (d < 90) this.splash(this.out3d(volume * Math.min(1, 6 / Math.max(2, d)), at));
  }

  /** Passo. */
  step(surface: StepSurface, volume: number): void {
    if (surface === 'water') {
      this.splash(this.out(volume));
      return;
    }
    this.play(stepClip(surface), volume * 0.8, (surface === 'wood' ? 0.85 : 1) * (0.92 + Math.random() * 0.16));
  }

  /** Atterraggio dopo un salto. */
  land(surface: StepSurface, strength: number): void {
    this.step(surface, Math.min(1.2, 0.6 + strength * 0.08));
    this.play('hurt', Math.min(0.3, 0.05 + strength * 0.02), 0.8);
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
    this.wind.gain.setTargetAtTime(0.05 + 0.04 * Math.sin(t * 0.13) + 0.02 * Math.sin(t * 0.71) + this.gusts * (0.22 + 0.1 * Math.sin(t * 0.9)), t, 0.3);
    // la risacca "respira": onde ogni 6-7 secondi
    const swell = 0.5 + 0.5 * Math.sin(t * 0.95);
    this.surf.gain.setTargetAtTime(this.seaNear * (0.06 + 0.12 * swell * swell), t, 0.4);
    if (!active || !this.distantBattle) return;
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
    const buf = this.clip(kind);
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (0.85 + Math.random() * 0.1);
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

  /** Cannonata lontana: lo sparo più grosso rallentato moltissimo, solo i bassi. */
  private artillery(dist: number, pan: number): void {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.clip('sniper');
    src.playbackRate.value = 0.3 + Math.random() * 0.08;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    const g = this.ctx.createGain();
    g.gain.value = Math.min(0.9, 600 / dist);
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(lp).connect(g).connect(p);
    p.connect(this.ambBus);
    p.connect(this.reverb);
    src.start();
  }

  // ------------------------------------------------------------ meccanica dell'arma

  /** Grilletto a vuoto: scatto del percussore. */
  dryFire(): void {
    this.play('click', 0.9);
  }
  magOut(): void {
    this.play('mag_out', 0.9);
  }
  magIn(): void {
    this.play('mag_in', 0.95);
  }
  /** Arma armata (carrello / leva). */
  charge(): void {
    this.play('charge', 0.9);
  }
  bolt(): void {
    this.play('bolt', 0.95);
  }
  pump(): void {
    this.play('pump', 0.95);
  }
  shellIn(): void {
    this.play('shell_in', 0.9);
  }
  draw(): void {
    this.play('draw', 0.9);
  }
  shellDrop(): void {
    this.play('shell_drop', 0.6, 0.95 + Math.random() * 0.1);
  }

  // ------------------------------------------------------------ colpi

  /** true se lo stesso tipo di suono è appena partito: i 9 pallini di un fucile a pompa arrivano insieme. */
  private crowded(kind: string): boolean {
    const now = performance.now();
    const close = now - (this.lastHeard.get(kind) ?? -1e9) < 40;
    if (!close) this.lastHeard.set(kind, now);
    return close;
  }
  private readonly lastHeard = new Map<string, number>();

  impact(surface: string, distance: number): void {
    const many = this.crowded('impact') ? 0.25 : 1;
    const name = surface === 'metal' ? 'impact_metal' : surface === 'wood' ? 'impact_wood' : surface === 'dirt' || surface === 'sand' ? 'impact_dirt' : 'impact_stone';
    this.play(name, (many * 0.9) / (1 + distance / 10), 0.92 + Math.random() * 0.16);
  }

  /** Colpo a segno: tonfo e metallo sul corpo, rintocco pieno alla testa, rintocco grave se cade. */
  hit(head: boolean, kill: boolean): void {
    if (!kill && this.crowded(head ? 'head' : 'body')) return;
    if (head) this.play('hit_head', 0.8);
    else if (!kill) this.play('hit', 0.85, 0.98 + Math.random() * 0.04);
    if (kill) this.play('kill', head ? 0.5 : 0.85, 1, head ? 0.07 : 0);
  }

  /** Siamo stati colpiti. */
  hurt(strength: number): void {
    this.play('hurt', Math.min(1, 0.4 + strength / 60));
  }

  /** Caricatore quasi vuoto: scatto leggero, più acuto quando restano pochissimi colpi. */
  lowAmmo(frac: number): void {
    this.play('click', 0.3, 1.2 - frac * 0.25, 0.03);
  }

  // ------------------------------------------------------------ interfaccia

  uiHover(): void {
    this.play('click', 0.08, 1.25);
  }
  uiClick(): void {
    this.play('click', 0.6);
  }
  uiBack(): void {
    this.play('click', 0.5, 0.75);
  }
  /** Avvio della partita: l'arma viene armata. */
  uiStart(): void {
    this.play('charge', 0.8);
  }

  /** La zona inizia a stringersi: due rintocchi gravi. */
  zoneAlarm(): void {
    this.play('hit_head', 0.3, 0.5);
    this.play('hit_head', 0.3, 0.42, 0.35);
  }
}
