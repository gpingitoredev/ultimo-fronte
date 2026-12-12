/**
 * Campioni audio forniti dall'utente (assets/audio/sfx → /audio/sfx/...).
 * Un file con più suoni in fila (passi, raffica) viene diviso automaticamente
 * nei singoli eventi, trovando gli "attacchi" (i punti dove il volume sale di colpo).
 */
import { asset } from '../asset';

export interface SampleSet {
  pistol: AudioBuffer[];
  /** coda d'eco (presa dallo sparo con riverbero): dà "spazio" ai fucili */
  tail: AudioBuffer[];
  smg: AudioBuffer[];
  cock: AudioBuffer[];
  stepConcrete: AudioBuffer[];
  stepSand: AudioBuffer[];
  stepDirt: AudioBuffer[];
}

async function load(ctx: BaseAudioContext, file: string): Promise<AudioBuffer | null> {
  try {
    const res = await fetch(asset(`audio/sfx/${file}`));
    if (!res.ok) return null;
    return await ctx.decodeAudioData(await res.arrayBuffer());
  } catch {
    return null;
  }
}

/** Inviluppo (volume medio) a finestre di `win` secondi, mono. */
function envelope(buf: AudioBuffer, win: number): { env: Float32Array; step: number } {
  const step = Math.max(1, Math.round(buf.sampleRate * win));
  const n = Math.floor(buf.length / step);
  const env = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = i * step; k < (i + 1) * step; k++) s += Math.abs(d[k]!);
      env[i]! += s / step / buf.numberOfChannels;
    }
  }
  return { env, step };
}

/**
 * Divide il campione nei singoli eventi.
 * @param minGap  distanza minima tra due eventi (s)
 * @param maxLen  durata massima di un pezzo (s)
 * @param rise    quanto deve salire il volume rispetto alla finestra precedente per dire "nuovo evento"
 */
export function slice(ctx: BaseAudioContext, buf: AudioBuffer, minGap: number, maxLen: number, rise = 1.8): AudioBuffer[] {
  const win = 0.004;
  const { env, step } = envelope(buf, win);
  const peak = env.reduce((a, b) => Math.max(a, b), 0);
  const onsets: number[] = [];
  let last = -1e9;
  for (let i = 3; i < env.length; i++) {
    const prev = (env[i - 1]! + env[i - 2]! + env[i - 3]!) / 3;
    const isRise = env[i]! > peak * 0.12 && env[i]! > prev * rise;
    if (isRise && (i - last) * win >= minGap) {
      onsets.push(i);
      last = i;
    }
  }
  const out: AudioBuffer[] = [];
  onsets.forEach((o, k) => {
    const start = Math.max(0, (o - 2) * step);
    const nextOnset = k + 1 < onsets.length ? (onsets[k + 1]! - 1) * step : buf.length;
    const end = Math.min(buf.length, nextOnset, start + Math.round(maxLen * buf.sampleRate));
    const len = end - start;
    if (len < buf.sampleRate * 0.03) return;
    const piece = ctx.createBuffer(buf.numberOfChannels, len, buf.sampleRate);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const src = buf.getChannelData(c).subarray(start, end);
      const dst = piece.getChannelData(c);
      dst.set(src);
      // dissolvenza in uscita per evitare "click"
      const fade = Math.min(len, Math.round(buf.sampleRate * 0.02));
      for (let i = 0; i < fade; i++) dst[len - 1 - i]! *= i / fade;
    }
    out.push(piece);
  });
  return out;
}

/** Porta il picco a `peak` (i file originali arrivano anche oltre il massimo: suono rotto). */
function normalize(buf: AudioBuffer, peak = 0.85): AudioBuffer {
  let max = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) for (const v of buf.getChannelData(c)) max = Math.max(max, Math.abs(v));
  if (max === 0) return buf;
  const k = peak / max;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = d[i]! * k;
  }
  return buf;
}

/** Ritaglia da `from` secondi dopo il primo attacco fino alla fine, con dissolvenze. */
function trimFromOnset(ctx: BaseAudioContext, buf: AudioBuffer, from = 0, fadeIn = 0.002): AudioBuffer {
  const { env, step } = envelope(buf, 0.002);
  const peak = env.reduce((a, b) => Math.max(a, b), 0);
  const onset = Math.max(0, env.findIndex((v) => v > peak * 0.15) - 1) * step;
  const start = Math.min(buf.length - 1, onset + Math.round(from * buf.sampleRate));
  const len = buf.length - start;
  const out = ctx.createBuffer(buf.numberOfChannels, len, buf.sampleRate);
  const fi = Math.max(1, Math.round(fadeIn * buf.sampleRate));
  const fo = Math.min(len, Math.round(0.08 * buf.sampleRate));
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = out.getChannelData(c);
    d.set(buf.getChannelData(c).subarray(start));
    for (let i = 0; i < fi && i < len; i++) d[i]! *= i / fi;
    for (let i = 0; i < fo; i++) d[len - 1 - i]! *= i / fo;
  }
  return out;
}

export async function loadSamples(ctx: BaseAudioContext): Promise<SampleSet> {
  const [pistol, pistolRev, smg, cock, concrete, sand, dirt] = await Promise.all([
    load(ctx, 'pistol_shot.mp3'),
    load(ctx, 'pistol_shot_reverb.mp3'),
    load(ctx, 'smg_burst.mp3'),
    load(ctx, 'gun_cock.mp3'),
    load(ctx, 'steps_concrete.mp3'),
    load(ctx, 'steps_sand.mp3'),
    load(ctx, 'step_dirt.mp3'),
  ]);
  return {
    // pistola: lo sparo intero dall'attacco, con la sua coda naturale (niente tagli a metà)
    pistol: [pistol, pistolRev].filter((b): b is AudioBuffer => !!b).map((b) => normalize(trimFromOnset(ctx, b), 0.8)),
    // coda: l'eco dello sparo con riverbero, senza il colpo iniziale
    tail: pistolRev ? [normalize(trimFromOnset(ctx, pistolRev, 0.07, 0.03), 0.7)] : [],
    // raffica: un colpo ogni ~85 ms, ognuno ritagliato e normalizzato
    smg: smg ? slice(ctx, smg, 0.05, 0.5, 1.25).slice(2, 40).map((b) => normalize(b, 0.8)) : [],
    cock: cock ? slice(ctx, cock, 0.12, 0.6) : [],
    stepConcrete: concrete ? slice(ctx, concrete, 0.18, 0.4).map((b) => normalize(b, 0.7)) : [],
    stepSand: sand ? slice(ctx, sand, 0.25, 0.5).map((b) => normalize(b, 0.7)) : [],
    stepDirt: dirt ? [normalize(dirt, 0.7)] : [],
  };
}
