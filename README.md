# Ultimo Fronte

FPS 3D nel browser ambientato in un borgo italiano del 1944.
Stack: TypeScript, Vite, Three.js, Rapier (fisica), Node.js.

## Requisiti
- Node.js 20 o superiore (sviluppato con Node 25)
- pnpm (`npm install -g pnpm`)

## Avvio
```bash
pnpm install
pnpm dev          # apre il gioco su http://localhost:5173
pnpm test         # test della logica di gioco
pnpm typecheck    # controllo dei tipi
```

## Struttura
| Cartella | Contenuto |
|---|---|
| `shared/` | Logica di gioco pura (movimento, mappe, collisioni Rapier). Usata dal client e, dalla tappa 7, dal server. Nessuna grafica. |
| `shared/src/config/` | Parametri regolabili (es. `movement.ts`). |
| `shared/test/` | Test con Vitest. |
| `client/` | Grafica (Three.js), comandi, interfaccia. |
| `server/` | Server di gioco (dalla tappa 7). |
| `assets/` | Modelli, audio, texture. |
| `tools/blender/` | Script Blender che generano i modelli 3D. |
| `docs/previews/` | Anteprime renderizzate dei modelli. |

## Modelli 3D (Blender)
I soldati sono generati da script Python per Blender, in `tools/blender/`:
```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/blender/build_soldiers.py
```
Il comando crea `client/public/models/soldiers/{us,de,ru}.glb` (stesso scheletro e animazioni:
idle, run, jump, slide, shoot, reload, death) e le anteprime in `docs/previews/`.
Opzioni dopo `--`: `--static` (senza animazioni), `--no-export`, `--no-preview`.

Per vedere i modelli animati nel browser: `pnpm dev` e apri http://localhost:5173/viewer.html

## Comandi di gioco
W A S D muoversi · Spazio salto (tenuto: bunny hop) · Shift o C accovacciarsi / scivolata ·
scivolata + Spazio slide-hop · tasto destro mirare · F1 o P pannello parametri · R ricomincia · Esc libera il mouse.

I parametri modificati dal pannello restano salvati nel browser; il pulsante
"copia parametri movimento" li copia come JSON da incollare in `shared/src/config/movement.ts`.

## Multiplayer LAN
Verrà documentato alla tappa 8.
