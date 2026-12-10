/**
 * Logo di Ultimo Fronte: stemma originale (scudo con elmetto, due gradi da caporale e l'anno)
 * e scritta. Nessun simbolo nazionale o politico: solo elementi militari generici.
 * È SVG in codice: nitido a ogni dimensione, colori presi dal tema.
 */

/** Stemma: `size` in pixel. */
export function emblemSvg(size: number, idSuffix = ''): string {
  const g = `ufg${idSuffix}`;
  return `<svg class="uf-emblem" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">
  <defs>
    <linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3b3d2c"/>
      <stop offset="1" stop-color="#16170f"/>
    </linearGradient>
  </defs>
  <path d="M50 3 L93 18 L93 56 Q93 80 50 97 Q7 80 7 56 L7 18 Z" fill="url(#${g})" stroke="#f0a830" stroke-width="3"/>
  <path d="M50 10 L86 23 L86 56 Q86 75 50 89 Q14 75 14 56 L14 23 Z" fill="none" stroke="rgba(240,168,48,0.35)" stroke-width="1.2"/>
  <!-- elmetto: cupola, tesa e sottogola -->
  <path d="M27 52 Q27 27 50 25 Q73 27 73 52 Z" fill="#f0a830"/>
  <path d="M33 44 Q36 33 47 30" fill="none" stroke="#ffd98c" stroke-width="2.2" stroke-linecap="round" opacity="0.8"/>
  <rect x="20" y="51" width="60" height="6" rx="3" fill="#f0a830"/>
  <path d="M30 57 Q50 69 70 57" fill="none" stroke="#c98a22" stroke-width="2"/>
  <!-- gradi -->
  <path d="M32 66 L50 75 L68 66" fill="none" stroke="#f0a830" stroke-width="4.2" stroke-linejoin="miter"/>
  <path d="M32 74.5 L50 83.5 L68 74.5" fill="none" stroke="#f0a830" stroke-width="4.2" stroke-linejoin="miter"/>
  <text x="50" y="19.5" text-anchor="middle" font-family="DIN Condensed, Bahnschrift, Oswald, Arial Narrow, sans-serif" font-weight="700" font-size="9" letter-spacing="1.5" fill="#f0a830">1944</text>
</svg>`;
}

/** Stemma + scritta, per la barra del menu. */
export function logoHtml(size = 40): string {
  return `<div class="uf-logo">${emblemSvg(size, 'bar')}<div class="uf-word"><b>Ultimo</b><span>Fronte</span></div></div>`;
}
