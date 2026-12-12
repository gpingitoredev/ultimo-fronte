/**
 * Banco dei suoni: un solo file (public/suoni/banco.flac) con tutti i campioni in fila e una
 * tabella (banco.json) che dice dove comincia e quanto dura ognuno.
 * Lo prepara tools/audio/build_samples.mjs partendo dalle registrazioni vere.
 */
import { asset } from '../asset';

export type Bank = ReadonlyMap<string, readonly AudioBuffer[]>;

export async function loadBank(ctx: BaseAudioContext): Promise<Bank> {
  const [audio, table] = await Promise.all([
    fetch(asset('suoni/banco.flac')).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)),
    fetch(asset('suoni/banco.json')).then((r) => r.json() as Promise<Record<string, [start: number, length: number][]>>),
  ]);
  const data = audio.getChannelData(0);
  return new Map(
    Object.entries(table).map(([name, clips]) => [
      name,
      clips.map(([start, length]) => {
        const from = Math.round(start * audio.sampleRate);
        const clip = ctx.createBuffer(1, Math.round(length * audio.sampleRate), audio.sampleRate);
        clip.copyToChannel(data.subarray(from, from + clip.length), 0);
        return clip;
      }),
    ]),
  );
}
