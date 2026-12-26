/** Colori e nomi dei quattro venti: usati da grafica, interfaccia, armi e particelle. */
import type { Wind } from '@uf/shared';
import { tr } from '../i18n';

export const WIND_COLOR: Record<Wind, number> = { tramontana: 0x6fd0f7, scirocco: 0xf59a2f, ponente: 0x63c04a, levante: 0xff5533 };
export const WIND_NAME: Record<Wind, string> = { tramontana: tr('Tramontana'), scirocco: tr('Scirocco'), ponente: tr('Ponente'), levante: tr('Levante') };
export const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;
