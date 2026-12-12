---
name: nuovo-modello
description: Crea con Blender un nuovo modello 3D per Ultimo Fronte (edifici, ostacoli, veicoli, oggetti) con uno script Python, collisioni e anteprima. Usala quando serve un oggetto 3D, un pezzo di mappa o una modifica a un modello.
---

# Nuovo modello 3D

I pezzi nascono da script: così si correggono cambiando un numero, e chiunque li può rigenerare.

## Passi
1. Cerca misure vere e scrivile in un commento.
2. Aggiungi una funzione in `tools/blender/borgo/omaha.py` (spiaggia), `normandy.py` (villaggio) o `props.py` (oggetti). Copia lo schema di una vicina: crea un `Module(nome, categoria)`, aggiungi forme con `m.add` e `m.box`, scatole di collisione con `m.collider`. Poi inseriscila in `ALL`.
3. Assi in Blender: Z in alto, il fronte guarda -Y. Nel gioco il fronte guarda +Z.
4. Materiali: usa quelli esistenti (`wood`, `paint`, `concrete`, `burnt`, …); le texture stanno in `client/public/textures/`.
5. Collisioni: poche scatole semplici, mai la mesh intera.

## Esportare e guardare
```bash
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender   # cambia il percorso sul tuo sistema
$BLENDER -b --factory-startup --python-exit-code 1 -P tools/blender/build_omaha.py -- --esporta
$BLENDER -b --factory-startup -P tools/blender/build_borgo_modules.py
```
**Mostra l'anteprima e aspetta il sì prima di usarlo nel gioco.** Poi piazzalo nella disposizione della mappa (`shared/src/maps/*/`).

## Controllo
`pnpm test` verifica che ogni pezzo piazzato esista e che le tappe siano raggiungibili a piedi. Poi camminaci attorno nel gioco.
