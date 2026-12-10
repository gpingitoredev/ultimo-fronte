/**
 * Effetti sonori sintetizzati con la Web Audio API (nessun file audio necessario).
 *
 * Sparo = 4 strati:
 *   schiocco (rumore acuto, pochi ms) + corpo (rumore filtrato) + botto (sinusoide che scende)
 *   + coda/eco (rumore cupo che si spegne lentamente, come in un paese tra le case).
 * I suoni degli spari vengono "pre-registrati" all'avvio (3 varianti per tipo) per non pesare durante il gioco.
 */
import type { SoundKind } from '@uf/shared';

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

export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private shots = new Map<SoundKind, AudioBuffer[]>();
  private noise!: AudioBuffer;
  private ready = false;

  constructor(private readonly settings: { sfxVolume: number }) {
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
    comp.threshold.value = -10;
    comp.ratio.value = 4;
    this.master = ctx.createGain();
    this.master.connect(comp).connect(ctx.destination);
    this.noise = noiseBuffer(ctx, 1, 99);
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

  /** Sparo. `distance` in metri (0 = il nostro). */
  shot(kind: SoundKind, pitch: number, volume: number, distance = 0, pan = 0): void {
    const list = this.shots.get(kind);
    if (!list || !this.ctx) return;
    const att = 1 / (1 + distance / 25);
    const out = this.out(volume * 0.55 * att, pan);
    if (!out) return;
    const src = this.ctx.createBufferSource();
    src.buffer = list[Math.floor(Math.random() * list.length)]!;
    src.playbackRate.value = pitch * (0.96 + Math.random() * 0.08) * (distance > 60 ? 0.85 : 1);
    if (distance > 30) {
      // da lontano si sentono soprattutto i bassi
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = Math.max(600, 6000 - distance * 40);
      src.connect(lp).connect(out);
    } else {
      src.connect(out);
    }
    src.start();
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
  /** Caricatore fuori. */
  magOut(): void {
    this.tick(1800, 0.05, 0.6);
    this.tick(900, 0.08, 0.4, 0.06);
  }
  /** Caricatore dentro. */
  magIn(): void {
    this.tick(1200, 0.06, 0.9);
    this.tick(2600, 0.03, 0.5, 0.02);
  }
  /** Arma armata (carrello / leva). */
  charge(): void {
    this.tick(1500, 0.06, 0.7);
    this.tick(2200, 0.05, 0.7, 0.12);
  }
  bolt(): void {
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
  hit(head: boolean, kill: boolean): void {
    this.tone(head ? 1900 : 1300, 0.05, 0.25);
    if (kill) this.tone(head ? 2600 : 1800, 0.08, 0.25, 0.06);
  }
}
