/**
 * Banco dei suoni del gioco, ricavato SOLO dalle registrazioni in assets/audio/sfx (nessuna sintesi).
 *
 *   node tools/audio/build_samples.mjs        (serve ffmpeg)
 *
 * Ogni suono è fatto di uno o più "strati": un pezzo di registrazione, a una certa velocità
 * (più lento = più grave = arma più grossa), con volume e filtri. Tutti i suoni finiscono uno
 * dopo l'altro in un solo file (client/public/suoni/banco.flac); banco.json dice dove sta ognuno.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const RATE = 44100;
const cache = new Map();

/** Legge una registrazione come campioni mono. */
function read(name) {
  if (!cache.has(name)) {
    const b = execFileSync('ffmpeg', ['-v', 'error', '-i', `${ROOT}/assets/audio/sfx/${name}.mp3`, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1e9 });
    cache.set(name, new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
  }
  return cache.get(name);
}

/** Filtro biquad (formule RBJ): toglie gli acuti ('lp') o i bassi ('hp'). */
function filter(x, type, hz) {
  const w = (2 * Math.PI * hz) / RATE, c = Math.cos(w), a = Math.sin(w) / 1.414;
  const k = type === 'lp' ? (1 - c) / 2 : (1 + c) / 2;
  const b0 = k / (1 + a), b1 = ((type === 'lp' ? 2 : -2) * k) / (1 + a), a1 = (-2 * c) / (1 + a), a2 = (1 - a) / (1 + a);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x.map((v) => {
    const y = b0 * v + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = y;
    return y;
  });
}

/**
 * Uno strato. `at` è il punto indicativo (s): l'attacco esatto viene cercato da solo, così
 * lo sparo parte nell'istante del clic, senza silenzio davanti.
 */
function layer({ src, at, len, rate = 1, gain = 1, hp, lp, delay = 0, fade = 0.35 }) {
  const x = read(src);
  const from = Math.max(0, Math.round((at - 0.015) * RATE)), near = Math.round((at + 0.05) * RATE);
  let peak = 0;
  for (let i = from; i < near; i++) peak = Math.max(peak, Math.abs(x[i] ?? 0));
  let on = from;
  while (Math.abs(x[on] ?? 0) < peak * 0.2 && on < near) on++;
  on = Math.max(0, on - Math.round(0.001 * RATE));
  const n = Math.round(len * RATE);
  let y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = on + i * rate, k = Math.floor(p), f = p - k;
    const [a, b, c, d] = [x[k - 1] ?? 0, x[k] ?? 0, x[k + 1] ?? 0, x[k + 2] ?? 0];
    y[i] = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }
  if (hp) y = filter(y, 'hp', hp);
  if (lp) y = filter(y, 'lp', lp);
  const fi = 0.0007 * RATE, fo = fade * n;
  let max = 0;
  for (const v of y) max = Math.max(max, Math.abs(v));
  return { delay: Math.round(delay * RATE), y: y.map((v, i) => (v / (max || 1)) * gain * Math.min(1, i / fi) * Math.min(1, (n - 1 - i) / fo) ** 1.5) };
}

/** Somma gli strati; `drive` satura dolcemente (più pieno e potente), poi porta il picco a `peak`. */
function mix(layers, { drive = 1, peak = 0.89 } = {}) {
  const ls = layers.map(layer);
  const out = new Float32Array(Math.max(...ls.map((l) => l.delay + l.y.length)));
  for (const l of ls) l.y.forEach((v, i) => (out[l.delay + i] += v));
  let max = 0;
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.tanh(out[i] * drive);
    max = Math.max(max, Math.abs(out[i]));
  }
  return out.map((v) => (v * peak) / max);
}

const P = { src: 'pistol_shot', at: 0.15 };
const PR = { src: 'pistol_shot_reverb', at: 0.02 };
const R = { src: 'rifle_shot_echo', at: 0.015 };
const COCK1 = { src: 'gun_cock', at: 0.45 }, COCK2 = { src: 'gun_cock', at: 0.81 };
const LOAD1 = { src: 'gun_load', at: 0.24 }, LOAD2 = { src: 'gun_load', at: 0.49 };
const DING = { src: 'headshot_ding', at: 0.16 };
const THUD = { src: 'body_hit', at: 0.085 };
/** i colpi più netti dentro la raffica */
const BURST = [0.16, 0.249, 0.504, 0.589, 0.673].map((at) => ({ src: 'smg_burst', at }));
/** la raffica è troppo fitta per avere una coda: si prende dallo sparo con riverbero */
const burstTail = { ...PR, len: 0.5, rate: 1.05, gain: 0.4, lp: 4500, fade: 0.8 };

const bank = {
  // --- spari
  pistol: [1, 0.97].map((r) => mix([{ ...P, len: 0.85, rate: r }, { ...PR, len: 0.7, rate: r, gain: 0.3, lp: 5000 }], { drive: 1.3 })),
  revolver: [0.84, 0.81].map((r) => mix([{ ...P, len: 1.2, rate: r }, { ...R, len: 1.2, rate: 1.05, gain: 0.55 }], { drive: 1.6 })),
  smg: BURST.map((b) => mix([{ ...b, len: 0.078, fade: 0.25 }, burstTail], { drive: 2 })),
  rifle: BURST.slice(0, 3).map((b, i) => mix([{ ...R, len: 0.9, rate: 1.12 - i * 0.03, fade: 0.7 }, { ...b, len: 0.078, rate: 0.9, gain: 0.6 }], { drive: 2.4 })),
  dmr: [1, 0.97].map((r) => mix([{ ...R, len: 1.6, rate: r, fade: 0.6 }, { ...P, len: 0.6, rate: 0.8 * r, gain: 0.5 }], { drive: 1.7 })),
  sniper: [0.88, 0.86].map((r) => mix([{ ...R, len: 2.6, rate: r, fade: 0.6 }, { ...P, len: 0.8, rate: 0.66, gain: 0.5, lp: 4000 }], { drive: 2 })),
  // fucile a pompa: lo sparo grosso rallentato (botto largo) + la pistola molto grave (corpo)
  shotgun: [1, 0.96, 0.93].map((r) => mix([{ ...R, len: 1.3, rate: 0.74 * r, fade: 0.7 }, { ...P, len: 0.9, rate: 0.6 * r, gain: 0.95, lp: 5500 }, { ...PR, len: 0.5, rate: 0.8 * r, gain: 0.35, hp: 900 }], { drive: 2.4 })),
  // --- meccanica
  pump: [mix([{ ...COCK1, len: 0.24, rate: 0.85 }, { ...COCK2, len: 0.34, rate: 0.82, delay: 0.2 }], { drive: 1.4, peak: 0.7 })],
  bolt: [mix([{ ...LOAD1, len: 0.2, rate: 0.9, gain: 0.8 }, { ...COCK1, len: 0.2, rate: 1.05, delay: 0.13, gain: 0.7 }, { ...COCK2, len: 0.3, rate: 1.05, delay: 0.33 }], { peak: 0.65 })],
  charge: [mix([{ ...COCK1, len: 0.22, rate: 1.1 }, { ...COCK2, len: 0.3, rate: 1.1, delay: 0.17 }], { peak: 0.6 })],
  mag_out: [mix([{ ...LOAD1, len: 0.22 }], { peak: 0.5 })],
  mag_in: [mix([{ ...LOAD2, len: 0.22 }], { peak: 0.65 })],
  shell_in: [1.2, 1.28].map((rate) => mix([{ ...LOAD2, len: 0.13, rate }], { peak: 0.55 })),
  click: [mix([{ ...LOAD1, len: 0.07, rate: 1.5 }], { peak: 0.5 })],
  draw: [mix([{ ...LOAD1, len: 0.2, rate: 0.95, lp: 5000 }], { peak: 0.3 })],
  shell_drop: [1.9, 2.2].map((rate) => mix([{ ...DING, at: 0.254, len: 0.07, rate, hp: 3000 }], { peak: 0.12 })),
  // --- colpi a segno
  hit: [mix([{ ...THUD, len: 0.2 }, { ...DING, at: 0.254, len: 0.16, rate: 1.25, hp: 1500, gain: 0.6, fade: 0.8 }], { drive: 1.3, peak: 0.8 })],
  hit_head: [mix([{ ...DING, at: 0.08, len: 0.9, fade: 0.8 }], { peak: 0.89 })],
  kill: [mix([{ ...THUD, len: 0.3, rate: 0.8 }, { ...DING, len: 0.7, rate: 0.82, gain: 0.8, delay: 0.05, fade: 0.8 }], { drive: 1.4, peak: 0.85 })],
  hurt: [mix([{ ...THUD, len: 0.35, rate: 0.72 }], { drive: 1.5, peak: 0.85 })],
  // --- proiettili contro le superfici
  impact_stone: [0.299, 3.193].map((at) => mix([{ src: 'steps_concrete', at, len: 0.12, rate: 1.7 }], { drive: 1.5, peak: 0.6 })),
  impact_metal: [mix([{ ...LOAD1, len: 0.08, rate: 1.3 }, { ...DING, at: 0.254, len: 0.35, rate: 1.5, hp: 1500, gain: 0.5, fade: 0.9 }], { peak: 0.6 })],
  impact_wood: [mix([{ src: 'steps_concrete', at: 4.141, len: 0.14, rate: 1.05, lp: 2500 }], { drive: 1.5, peak: 0.6 })],
  impact_dirt: [mix([{ src: 'step_dirt', at: 0.11, len: 0.18, rate: 1.4 }], { peak: 0.5 })],
  // --- passi
  step_concrete: [0.299, 3.193, 4.141, 6.086].map((at) => mix([{ src: 'steps_concrete', at, len: 0.32 }], { peak: 0.7 })),
  step_sand: [0.31, 0.95, 1.67, 2.35, 3.11, 5.02].map((at) => mix([{ src: 'steps_sand', at, len: 0.3, hp: 70 }], { peak: 0.7 })),
  step_dirt: [0.11, 0.718].map((at) => mix([{ src: 'step_dirt', at, len: at > 0.5 ? 0.11 : 0.3 }], { peak: 0.7 })),
};

const GAP = Math.round(0.03 * RATE);
const table = {};
const parts = [];
let pos = GAP;
for (const [name, list] of Object.entries(bank)) {
  table[name] = list.map((s) => {
    const entry = [+(pos / RATE).toFixed(5), +(s.length / RATE).toFixed(5)];
    parts.push([pos, s]);
    pos += s.length + GAP;
    return entry;
  });
}
const all = new Float32Array(pos);
for (const [p, s] of parts) all.set(s, p);
const dir = `${ROOT}/client/public/suoni`;
mkdirSync(dir, { recursive: true });
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-sample_fmt', 's16', '-compression_level', '12', '-map_metadata', '-1', `${dir}/banco.flac`], { input: Buffer.from(all.buffer) });
writeFileSync(`${dir}/banco.json`, JSON.stringify(table));
console.log(`${Object.keys(table).length} suoni, ${parts.length} campioni, ${(pos / RATE).toFixed(1)} s`);
