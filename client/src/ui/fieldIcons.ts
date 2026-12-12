import { periodPath } from '../weapons/models';
import type { WeaponDef } from '@uf/shared';

/** Sagome originali per il piccolo formato degli slot. Il colore segue lo stato del riquadro. */
const shapes: Record<WeaponDef['family'], string> = {
  carabina: 'M2 14l28-3 6-4h16v2h23l3 2h15V8h3v3h12v3H79l-6 3H58l-1 9-10-2 1-7H35l-5 3-4-1-20 8H2z',
  semiautomatico: 'M2 16l25-5 6-4h17l2 2h25l3 2h17V8h3v3h10v3H84l-8 3H43l-5 3-8-1-24 8H2z',
  fucile_assalto: 'M1 13l26-3 6-4h22v2h22l2 2h16l3-4h2v5h10v3H76l-3 3H59l5 11-11 2-5-13h-9l-5 11-7-2 3-10h-5L4 23H1z',
  mitra: 'M7 12l18-1 7-3h30V6h5v4h28V8h3v3h6v5H67l-5 3H52l2 12H44l-1-13h-9l-5 10-7-2 4-10L9 22H7z',
  bullpup: 'M5 10h19l4-5h29l4 5h20v2h24v4H80l-6 3H55l-5 9-7-1 1-8H33l2 10H24l-2-10H11l-3 4H5z',
  fucile_pompa: 'M2 16l26-4 5-4h60l2-2h3v2h11v5H90v3H79v3H56v-3H37l-7 5-5-1-20 7H2z',
  doppietta: 'M2 16l24-4 8-4h61V6h3v2h12v6H69l-6 3H38l-8 4-4-1-20 7H2z',
  precisione: 'M2 15l24-3 7-3h6V7h-7V3h9v1h12l4-2h7v6h-7l-4-1h-2v3h20l5 2h33v3H79l-6 2H55v5h-9v-5H36l-7 5-4-1-19 7H2z',
  pistola: 'M35 6h4V4h4v2h30V4h3v2h3v7H65l-2 3h-5l-3 5H45l-3 9H30l6-15-4-3h-3V9h5zm13 9-2 4h7l2-4z',
  revolver: 'M32 9l4-4 5 2 3-2h12l2 3h18l2-3h3v8H60l-3 4h-3l-2 5h-9l-3 8H27l3-9 5-5-3-3zm12 8-1 3h7l1-3z',
};

export function slotIcon(def: WeaponDef): string {
  const image = periodPath(def.model);
  if (image) return `<i class="slot-figure" aria-hidden="true" style="background:currentColor;mask:url('${image}.png') center / contain no-repeat"></i>`;
  const small = def.slot === 'secondaria';
  return `<svg aria-hidden="true" viewBox="0 0 112 32" class="slot-figure${small ? ' short' : ''}">
    <path d="${shapes[def.family]}" fill="currentColor" fill-rule="evenodd"/>
    <path d="${small ? 'M40 9h33M36 21h5m-6 3h5' : 'M6 17l15-3m18-2h29'}" stroke="#142431" stroke-width="1.45" opacity=".55"/>
  </svg>`;
}

export const skull = `<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" class="field-skull">
  <path fill-rule="evenodd" d="M4 13C4 6 9 2 16 2s12 4 12 11l-1 7-5 3v5l-3 1v-5h-2v6h-2v-6h-2v5l-3-1v-5l-5-3zM8 12q-2 8 5 6l1-3zm16 0-6 3 1 3q7 2 5-6zm-8 5-2 5h4z"/>
</svg>`;
