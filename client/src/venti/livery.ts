/** Livrea delle armi: i legni prendono il colore del vento di chi le porta, i metalli diventano antracite. */
import * as THREE from 'three';
import { RUNNERS } from '@uf/shared';
import { WIND_COLOR } from './palette';

const COLOR = new Map(RUNNERS.flatMap((r) => r.loadout.map((w) => [w, WIND_COLOR[r.wind]] as const)));

export function paintWeapon(id: string, g: THREE.BufferGeometry): void {
  const hex = COLOR.get(id), at = g.getAttribute('color');
  if (hex === undefined || !at) return;
  const tone = new THREE.Color(hex), steel = new THREE.Color(0x333a4d), c = new THREE.Color(), hsl = { h: 0, s: 0, l: 0 };
  for (let i = 0; i < at.count; i++) {
    c.setRGB(at.getX(i), at.getY(i), at.getZ(i)).getHSL(hsl);
    // legno e cuoio sono aranciati; tutto il resto è metallo o vetro
    const wood = hsl.h > 0.015 && hsl.h < 0.14 && hsl.s > 0.2;
    if (!wood && (hsl.l > 0.45 || hsl.s > 0.5)) continue; // luccichii e lenti restano com'erano
    const base = wood ? tone : steel, k = wood ? 0.6 + Math.min(1, hsl.l * 4) * 0.6 : 0.45 + Math.min(1, hsl.l * 5) * 0.9;
    at.setXYZ(i, base.r * k, base.g * k, base.b * k);
  }
  at.needsUpdate = true;
}
