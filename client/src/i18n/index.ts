/**
 * Lingue del gioco. I testi si scrivono in italiano nel codice, dentro `tr('…')`: la frase italiana è
 * anche la chiave della traduzione in `en.json`. Se una traduzione manca resta l'italiano, e un test lo segnala.
 *
 * - `{nome}` è un posto da riempire: tr('ne restano {n}', { n: 3 });
 * - dopo `|` c'è un appunto per chi traduce, quando la stessa parola ha due sensi: tr('Mitra|gruppo').
 */
import en from './en.json';

export type Lang = 'it' | 'en';
const KEY = 'uf.lang';

function choose(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'it' || saved === 'en') return saved;
  } catch { /* navigazione privata: decide la lingua del browser */ }
  return navigator.language.toLowerCase().startsWith('it') ? 'it' : 'en';
}

export const lang: Lang = choose();
document.documentElement.lang = lang;

const words = en as Record<string, string>;

export function tr(text: string, values: Record<string, string | number> = {}): string {
  const out = (lang === 'en' ? words[text] : undefined) ?? text.split('|')[0]!;
  return out.replace(/\{(\w+)\}/g, (all, k: string) => (k in values ? String(values[k]) : all));
}

/** Numero con la virgola o con il punto. */
export const decimal = (s: string): string => (lang === 'it' ? s.replace('.', ',') : s);

/** La lingua si sceglie nel menu: la pagina riparte, così ogni testo è subito quello giusto. */
export function setLang(l: Lang): void {
  if (l === lang) return;
  localStorage.setItem(KEY, l);
  location.reload();
}
