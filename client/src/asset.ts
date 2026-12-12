/**
 * Indirizzo di un file di `public/` (modelli, texture, cielo) o dell'audio.
 * In locale il gioco sta alla radice del sito ("/"); su GitHub Pages sta in una
 * sottocartella ("/ultimo-fronte/"): Vite mette quella giusta in BASE_URL.
 */
export const asset = (path: string): string => import.meta.env.BASE_URL + path.replace(/^\//, '');

/** Versione pubblicata come sole pagine (GitHub Pages): manca il server, quindi niente partite in rete. */
export const STATIC_SITE = import.meta.env.VITE_STATIC === '1';
