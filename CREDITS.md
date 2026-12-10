# Crediti e licenze

## Librerie
| Nome | Uso | Licenza |
|---|---|---|
| [Three.js](https://threejs.org) | rendering 3D | MIT |
| [Rapier](https://rapier.rs) (`@dimforge/rapier3d-compat`) | collisioni e fisica | Apache-2.0 |
| [lil-gui](https://lil-gui.georgealways.com) | pannello dei parametri | MIT |
| [Vite](https://vite.dev), [Vitest](https://vitest.dev), [TypeScript](https://www.typescriptlang.org) | sviluppo e test | MIT / Apache-2.0 |

## Asset
| Asset | Fonte | Licenza |
|---|---|---|
| Soldati americano, tedesco e sovietico, elmetti, animazioni | creati con gli script in `tools/blender/` | originali del progetto |
| Kit modulare del borgo e oggetti della Normandia (muri, tetti, bunker, ostacoli, mezzi da sbarco, siepi…) | `tools/blender/build_borgo_modules.py` | originali del progetto |
| Texture (intonaco, pietra, coppi, legno, ciottolato…) | generate proceduralmente da `tools/blender/borgo/textures.py` | originali del progetto |
| Cielo HDRI | renderizzato con il cielo fisico di Blender (`tools/blender/build_sky.py`) | originale del progetto |
| 40 armi (pistole, revolver, mitra, fucili, fucili a pompa, fucili di precisione) | [Quaternius – Ultimate Gun Pack](https://quaternius.com/packs/ultimategun.html), convertite con `tools/blender/build_weapons.py` | CC0 1.0 |
| Spari di pistola, raffica, armamento, passi su cemento/sabbia/terra (file in `assets/audio/sfx/`, non nel repository) | Pixabay (freesound_community e altri autori) | Licenza Pixabay |
| Musica (file in `assets/audio/music/`, non nel repository) | fornita dall'autore del progetto | da verificare |
| Tutti gli altri suoni (botti, eco, meccanica, impatti, sottofondo di battaglia, vento, mare) | sintetizzati dal gioco (`client/src/audio/`) | originali del progetto |
