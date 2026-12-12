/** Pittogrammi del menu a griglia 24 px. Il pulsante fornisce il nome accessibile. */
const paths = {
  gioca: 'M6 4l13 8L6 20z',
  soldato: 'M5 10c0-9 14-9 14 0M3 10h18M7 11c0 8 10 8 10 0M3 21l2-3 3-1 4 3 4-3 3 1 2 3',
  impostazioni: 'M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11M8 4h4v4H8zM13 10h4v4h-4zM6 16h4v4H6z',
  classifica: 'M3 20V10h6v10M9 20V4h6v16M15 20v-7h6v7M2 20h20',
  crediti: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  arsenal: 'M3 7h18v13H3zM8 7V4h8v3M3 12h18M7 11v3m10-3v3',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  back: 'M20 12H5m6-6-6 6 6 6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 018 0v3M12 14v3',
  waves: 'M2 7q2 2 5 0t5 0 5 0 5 0M2 12q2 2 5 0t5 0 5 0 5 0M2 17q2 2 5 0t5 0 5 0 5 0',
  turn: 'M7 8c-3 1-5 2-5 4 0 3 5 5 10 5s10-2 10-5c0-2-2-3-5-4M9 14l3 3-3 3M12 4v6',
  rank: 'M4 5l8 5 8-5M4 10l8 5 8-5M4 15l8 5 8-5',
  check: 'M4 12l5 5L20 6',
  quit: 'M10 4H4v16h6M9 12h12l-5-5m5 5-5 5',
  pause: 'M8 5v14m8-14v14',
  pin: 'M18.5 9c0 4-6.5 12-6.5 12S5.5 13 5.5 9a6.5 6.5 0 1 1 13 0ZM14 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
};
export function icon(name: keyof typeof paths): string {
  return `<svg class="uf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
    stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
