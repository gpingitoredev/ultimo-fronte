/** Spiaggia di Dog Green come mappa del gioco: disposizione, collisioni, terreno e confini. */
import borgo from '../borgo/modules.colliders.json' with { type: 'json' };
import pezzi from './pezzi.colliders.json' with { type: 'json' };
import type { BoxDef, MapDef, ModuleInfo } from '../mapDef.js';
import { townModules } from '../normandia/town.js';
import { OMAHA, omahaHeight, omahaLayout, omahaSurface } from './layout.js';

export { BREACH_X, OMAHA, omahaHeight, omahaSurface, type OmahaSurface } from './layout.js';

export function buildOmaha(): MapDef {
  const { placements, smoke, boat, gate } = omahaLayout();
  const ground = (x: number, z: number) => ({ x, y: omahaHeight(x, z), z });
  // munizioni: al muro, oltre la strada, nella trincea
  const supplies = [[13.5, -2.6, 0.2], [40, 13, 1.4], [41.5, 132, 0.3]].map(([x, z, yaw]) => ({ pos: ground(x!, z!), item: 'ammo', yaw: yaw! }));
  for (const { pos, yaw } of supplies) placements.push({ m: 'chest44', ...pos, ry: yaw });

  // si gioca un po' dentro i bordi del terreno
  const b = { x0: OMAHA.x0 + 3, x1: OMAHA.x1 - 3, z0: OMAHA.z0 + 3, z1: OMAHA.z1 - 8 };
  const wall = (x: number, z: number, sx: number, sz: number): BoxDef => ({ pos: { x, y: 20, z }, size: { x: sx, y: 90, z: sz }, color: 0, invisible: true });
  const w = b.x1 - b.x0 + 4, d = b.z1 - b.z0 + 4, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  return {
    name: 'Dog Green',
    spawn: { x: 8, y: 0.25, z: -156.5 },
    spawnYaw: Math.PI,
    boxes: [wall(b.x0 - 0.5, cz, 1, d), wall(b.x1 + 0.5, cz, 1, d), wall(cx, b.z0 - 0.5, w, 1), wall(cx, b.z1 + 0.5, w, 1)],
    placements,
    modules: {
      ...(borgo as Record<string, ModuleInfo>), ...(pezzi as Record<string, ModuleInfo>),
      // qui i ricci sono il riparo principale: la scatola copre chi sta accovacciato anche dal tiro che arriva dall'alto
      hedgehog: { category: 'ferro', colliders: [{ c: [0, 0.75, 0], s: [1.35, 1.55, 1.35], q: [0, 0, 0, 1] }] },
      chest44: townModules.chest44!,
    },
    actors: { boat, gate },
    supplies,
    smoke,
    terrain: {
      half: 176,
      bounds: { x0: OMAHA.x0, x1: OMAHA.x1, z0: OMAHA.z0, z1: OMAHA.z1 },
      seaLevel: OMAHA.sea,
      height: omahaHeight,
      paved: (x, z) => (omahaSurface(x, z) === 'road' ? 1 : 0),
      sand: (_x, z) => (z < -11 ? 1 : 0),
    },
  };
}
