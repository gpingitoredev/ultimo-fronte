---
name: nuova-arma
description: Aggiunge un'arma a Ultimo Fronte o ne regola danno, rinculo, cadenza, zoom e suono. Usala quando si parla di armi, bilanciamento, rinculo o mirini.
---

# Nuova arma

## Solo i valori
Tutto sta in `shared/src/config/weapons.ts`: `FAMILY` dà il carattere della famiglia, ogni voce cambia solo quello che la distingue.

## Un'arma con un modello nuovo
1. Modella in Blender un'arma **di fantasia**: si può prendere ispirazione da un'epoca, non copiare un modello vero o di un altro gioco. Canna verso -Z nel file esportato, origine sull'impugnatura, misure in metri.
2. Esporta `client/public/models/atelier44/<id>.glb` e l'immagine per l'armeria `<id>.png`. Il nome comincia con `uf_`.
3. Aggiungi una riga ad `ATELIER44` in `weapons.ts`: `{ id, name, base, finish }`. `base` è l'arma da cui eredita il comportamento.
4. Mettila in un punto della mappa in `shared/src/maps/normandia/town.ts` e aggiorna il conteggio in `shared/test/atelier.test.ts`: il test vuole che ogni arma si possa trovare.
5. Aggiungi autore e licenza a `CREDITS.md`.

Il mirino a schermo si adatta da solo a famiglia e gittata (`client/src/ui/reticle.ts`).

## Controllo
```bash
pnpm typecheck && pnpm test
pnpm dev   # tasto B: armeria; poi il Poligono
```
Guarda l'arma in mano, mentre miri e mentre ricarichi. Mirando, la tacca di mira deve cadere al centro e l'arma non deve coprire il bersaglio.
