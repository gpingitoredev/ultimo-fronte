---
name: nuova-missione
description: Crea o modifica una missione della campagna di Ultimo Fronte (tratti, obiettivi, nemici, compagni, dialoghi, checkpoint). Usala quando si parla di missioni, campagna, obiettivi o nuove scene di gioco.
---

# Nuova missione

Una missione è una scheda di soli dati. Il motore la esegue, i test la controllano.

## Prima di scrivere
1. Chiedi luogo, data, reparto, che cosa deve provare chi gioca e come finisce. Proponi i tratti in una tabella e aspetta il sì.
2. Fatti storici: cita la fonte. Se una cosa è inventata, dillo. Niente simboli estremisti, niente violenza come spettacolo.

## Passi
1. Copia `shared/src/campaign/missions/prova.ts` in un file nuovo. I tipi sono spiegati in `shared/src/campaign/mission.ts`.
2. Per ogni tratto: `start`, `objective`, `goal` (`reach`, `eliminate`, `hold`, `carry`), `tip` (che cosa fare, una o due frasi). Metti un `checkpoint` ogni minuto o due.
3. Aggiungi la missione a `shared/src/campaign/missions/index.ts`.
4. Le battute stanno in `client/src/campaign/copione.json`; il file audio ha lo stesso nome (`client/public/voce/<id>.mp3`). Senza audio restano i sottotitoli.
5. Aggiungi la traduzione inglese di titolo, obiettivi, consigli, checkpoint e battute in `client/src/i18n/en.json`: il test dice quali mancano.
6. Per un esempio completo (sbarco, ferito, muro che salta, perdita di un compagno, chiusura) guarda `missions/dogGreen.ts`.

## Regole del gioco da rispettare
- Coordinate in metri: x verso est, z verso sud. L'altezza la trova il gioco.
- Una mitragliatrice avvisa sempre prima di colpire; dietro un riparo non si muore.
- `id` dei tratti: non riusarli con un altro significato, i salvataggi dei giocatori li contengono.

## Controllo
```bash
pnpm typecheck && pnpm test
pnpm dev   # poi /?map=<mappa>&missione=<id>
```
Giocala fino in fondo almeno una volta. Se non l'hai provata, scrivilo.
