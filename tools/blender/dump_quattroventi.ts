/** Scrive la mappa di Quattroventi (terreno, pezzi, lava) in un file che Blender sa montare. */
import { writeFileSync } from 'node:fs';
import { buildQuattroventi, islandMesh } from '../../shared/src/index';

const m = buildQuattroventi();
writeFileSync(process.argv[2]!, JSON.stringify({ terrain: islandMesh(), placements: m.placements, arena: m.arena }));
console.log(`${m.placements!.length} pezzi, ${m.arena.jets.length} soffi`);
