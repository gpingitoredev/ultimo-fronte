# Crediti e licenze

## Librerie
| Nome | Uso | Licenza |
|---|---|---|
| [Three.js](https://threejs.org) | rendering 3D | MIT |
| [Rapier](https://rapier.rs) (`@dimforge/rapier3d-compat`) | collisioni e fisica | Apache-2.0 |
| [lil-gui](https://lil-gui.georgealways.com) | pannello dei parametri | MIT |
| [Vite](https://vite.dev), [Vitest](https://vitest.dev), [TypeScript](https://www.typescriptlang.org) | sviluppo e test | MIT / Apache-2.0 |

## Asset
Immagini della presentazione (`docs/immagini/`): catture del gioco e render di Blender, originali del progetto.

| Asset | Fonte | Licenza |
|---|---|---|
| Soldati americano, tedesco e sovietico, elmetti, animazioni | creati con gli script in `tools/blender/` | originali del progetto |
| Kit modulare del borgo e oggetti della Normandia (muri, tetti, bunker, ostacoli, mezzi da sbarco, siepi…) | `tools/blender/build_borgo_modules.py` | originali del progetto |
| Texture (intonaco, pietra, coppi, legno, ciottolato…) | generate proceduralmente da `tools/blender/borgo/textures.py` | originali del progetto |
| Pezzi della spiaggia di Dog Green (`client/public/models/omaha/`): ostacoli, mezzo da sbarco, carri, casamatte, trincee, ville | `tools/blender/build_omaha.py` | originali del progetto |
| Armi "Serie 44" (10 modelli in `client/public/models/atelier44/`) | `tools/blender/Normandia_Atelier_44.blend` | originali del progetto |
| Quattroventi: isola, 4 personaggi e animazioni, pezzi della mappa (`client/public/models/quattroventi/`) | `tools/blender/build_quattroventi.py`, `shared/src/maps/quattroventi/` | originali del progetto |
| Cielo HDRI | renderizzato con il cielo fisico di Blender (`tools/blender/build_sky.py`) | originale del progetto |
| 40 armi (pistole, revolver, mitra, fucili, fucili a pompa, fucili di precisione) | [Quaternius – Ultimate Gun Pack](https://quaternius.com/packs/ultimategun.html), convertite con `tools/blender/build_weapons.py` | CC0 1.0 |
| Spari, armamento, ricarica, colpi a segno e passi: `client/public/suoni/`, ricavati con `tools/audio/build_samples.mjs` da registrazioni di freesound_community, u_t5wuow31g6, flutie8211 (gun shot and echo), cartoon_music (headshot ding), foisal72 (gun load), universfield (punch impact). Gli originali non sono nel repository | [Pixabay](https://pixabay.com) | Licenza Pixabay (non MIT: non si possono ridistribuire da soli) |
| Voci della campagna (`client/public/voce/`): personaggi inventati, voci sintetiche, nessuna voce di persone reali | dialoghi in gioco: [Qwen3-TTS](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base) in locale; racconto del capitano e di Tom: Google Gemini 3.8 Flash TTS | Qwen: modello Apache 2.0 · Google: termini delle API Gemini |
| Musica (file in `assets/audio/music/`, non nel repository) | fornita dall'autore del progetto | da verificare |
| Fruscii di vento, mare, schizzi e scivolata | generati dal gioco (`client/src/audio/`) | originali del progetto |
