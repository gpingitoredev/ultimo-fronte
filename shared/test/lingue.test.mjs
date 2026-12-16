// In JavaScript e non in TypeScript: legge i file del client, e `shared` non conosce Node.
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ATELIER44, GRENADE_NAME, MISSIONS, WEAPONS } from '../src/index.ts';

const CLIENT = resolve(import.meta.dirname, '../../client/src');
const en = JSON.parse(readFileSync(join(CLIENT, 'i18n/en.json'), 'utf8'));

/** Ogni testo che il gioco può mostrare: quelli scritti nel codice e quelli nei dati. */
function texts() {
  const out = new Set();
  for (const f of readdirSync(CLIENT, { recursive: true, encoding: 'utf8' })) {
    if (!f.endsWith('.ts') || f.startsWith('i18n')) continue;
    const code = readFileSync(join(CLIENT, f), 'utf8');
    for (const m of code.matchAll(/\btr\('((?:[^'\\]|\\.)*)'/g)) out.add(m[1].replace(/\\'/g, "'"));
  }
  for (const w of [...WEAPONS, ...ATELIER44]) out.add(w.name);
  out.add(GRENADE_NAME);
  for (const a of ATELIER44) out.add(a.finish);
  for (const s of ['primaria', 'secondaria', 'controlli', 'audio', 'grafica', 'comandi', 'basso', 'medio', 'alto', 'zona', 'Mitragliere', 'Mitragliatrice', 'Server pieno', 'Soldato', 'Partite', 'Vittorie', 'Uccisioni', 'Punti']) out.add(s);
  for (const m of MISSIONS) {
    out.add(m.title);
    if (m.closing) out.add(m.closing.caption);
    for (const s of m.stages) for (const t of [s.objective, s.checkpoint, s.tip]) if (t) out.add(t);
  }
  for (const b of JSON.parse(readFileSync(join(CLIENT, 'campaign/copione.json'), 'utf8'))) out.add(b.testo);
  return out;
}
const slots = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();

describe('lingue', () => {
  it('ogni testo del gioco ha la traduzione inglese', () => {
    expect([...texts()].filter((t) => !en[t])).toEqual([]);
  });
  it('le traduzioni tengono gli stessi posti da riempire, e non ce ne sono di inutili', () => {
    const all = texts();
    for (const [it, e] of Object.entries(en)) expect(slots(e), it).toBe(slots(it));
    expect(Object.keys(en).filter((k) => !all.has(k))).toEqual([]);
  });
});
