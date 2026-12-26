# Guida tecnica di Ultimo Fronte

Come è fatto il gioco, cartella per cartella. Per la presentazione torna al [README](../README.it.md).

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
| `shared/` | Logica di gioco pura (movimento, mappe, collisioni Rapier). Usata dal client e dal server. Nessuna grafica. |
| `shared/src/config/` | Parametri regolabili (es. `movement.ts`). |
| `shared/test/` | Test con Vitest. |
| `client/` | Grafica (Three.js), comandi, interfaccia. |
| `server/` | Server delle partite in rete locale. |
| `assets/` | Modelli, audio, texture. |
| `tools/blender/` | Script Blender che generano i modelli 3D. |
| `docs/previews/` | Anteprime renderizzate dei modelli. |

## Modelli 3D (Blender)
I soldati sono generati da script Python per Blender, in `tools/blender/`:
```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/blender/build_soldiers.py
```
Il comando crea `client/public/models/soldiers/{us,de,ru}.glb` (stesso scheletro e animazioni:
idle, walk, run, strafe_l, strafe_r, crouch_idle, crouch_walk, jump, slide, shoot, reload, death)
e le anteprime in `docs/previews/`. I modelli low-poly usano tre materiali e colori per vertice.
In `tools/blender/soldier/`, `portrait.py` costruisce i volti, `headgear.py` gli elmetti, `tailored.py`
le uniformi e i pesi delle articolazioni. Le animazioni conservano il rig a 19 ossa e la cinematica
inversa delle gambe. La scena `tools/blender/Ultimo_Fronte_Personaggi.blend` contiene i tre
personaggi e le 12 azioni condivise. Il comando rigenera i GLB dai sorgenti Python.
Opzioni dopo `--`: `--static` (senza animazioni), `--no-export`, `--no-preview`.

Il kit del borgo (moduli di muri, tetti, solai, scale e oggetti, con texture e collisioni) e il cielo:
```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/blender/build_borgo_modules.py
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/blender/build_sky.py
```
Creano `client/public/models/borgo/modules.glb`, `client/public/textures/*.png`,
`shared/src/maps/borgo/modules.colliders.json` (collisioni semplici, separate dalla grafica),
`client/public/env/sky.hdr` e le anteprime `docs/previews/borgo_*.png`, `sky.png`.
Le misure del kit (cella 3 m, piano 3 m, finestre, porte…) sono in `shared/src/maps/borgo/kit.json`.

Per vedere i modelli animati nel browser: `pnpm dev` e apri http://localhost:5173/viewer.html

## Mappe e grafica
- Il gioco parte in **Normandia, giugno 1944** (150 x 150 m): spiaggia con ostacoli e mezzi da sbarco,
  scogliera con bunker, trincee e filo spinato, villaggio normanno con chiesa, campi chiusi da siepi.
  Pianta in `shared/src/maps/normandia/`.
- **Dog Green** (missione 1 della campagna) su `?map=omaha&missione=dog_green`; pezzi e disposizione: `tools/blender/build_omaha.py`, `shared/src/maps/omaha/`.
- Altre mappe: il borgo italiano su http://localhost:5173/?map=borgo, la mappa di prova su ?map=test.
- Le piante sono generate da un seme fisso (sempre uguali): la stessa pianta serve a grafica e collisioni.
- Qualità grafica nel pannello (F1 / P → Grafica): **basso** (niente occlusione ambientale e bloom),
  **medio** (consigliato), **alto** (ombre e occlusione a piena risoluzione, per schede video potenti).

### Costa della Normandia

Il pontile è sulla spiaggia a ovest, a x = −51,4 m. La linea dell'acqua varia lungo la costa.
Sui fondali bassi si procede a guado. La profondità ai piedi riduce la velocità, ferma le scivolate
da 16 cm e fa rialzare il personaggio quando lo spazio lo consente. La simulazione a 60 Hz
usa il livello medio del mare sia sul client sia sul server. Onde e schiuma sono effetti visivi.

- `shared/src/maps/normandia/coast.ts` definisce posizioni e collisioni del kit.
- `client/src/render/coast.ts` genera i modelli in Three.js. `surf.ts` disegna la superficie del mare.
- `tools/blender/Normandia_Costa.blend` contiene una copia modificabile dei nuovi elementi
  e la battigia in posa statica. Le modifiche in Blender non si trasferiscono automaticamente al gioco.

## Comandi di gioco
W A S D muoversi · Spazio salto (tenuto: bunny hop) · Shift o C accovacciarsi / scivolata ·
scivolata + Spazio slide-hop · tasto sinistro sparare · tasto destro mirare · R ricaricare ·
1 / 2, rotellina o Q cambiare arma · B armeria · F1 o P pannello parametri ·
K torna al punto di partenza · Esc libera il mouse.

## Armi
- Tutti i valori (danno, cadenza, rinculo, dispersione, ricarica, gittata, zoom…) sono in
  `shared/src/config/weapons.ts`. I modelli si rigenerano con
  `Blender -b --factory-startup -P tools/blender/build_weapons.py` (cerca i .blend in `~/Downloads/Blends`).
- Mirando, il mirino dell'arma cade esattamente al centro dello schermo; lo zoom è quello
  dell'arma e la sensibilità del mouse si riduce in proporzione (impostazione "sensibilità mirando").
- Suoni: spari, armamento, colpi e passi sono registrazioni, raccolte nel banco `client/public/suoni/banco.flac`
  da `tools/audio/build_samples.mjs`. Generati restano solo vento, mare e schizzi.

I parametri modificati dal pannello restano salvati nel browser; il pulsante
"copia parametri movimento" li copia come JSON da incollare in `shared/src/config/movement.ts`.

## Battle royale

Dal menu: scheda **Battle royale**, con la difficoltà scelta sulla scheda (Recluta, Veterano, Eroe).
12 soldati tutti contro tutti, l'ultimo in piedi vince; la zona si restringe in 5 fasi (circa 3 minuti)
e fuori si perde vita, sempre più in fretta.

La logica è tutta in `shared/src/br/` (girerà uguale sul server):

- `zone.ts`: la zona, deterministica dato il seme;
- `navgrid.ts`: griglia di navigazione (celle da 2 m ricavate dalla fisica della mappa, A* e percorsi "tirati");
- `bot.ts`: il cervello dei bot. Usano gli stessi comandi del giocatore e non barano: vedono solo chi è in
  linea di vista e nel campo visivo, impiegano tempo a notare chi è lontano o fermo, reagiscono con un
  ritardo, la mira parte imprecisa e migliora, compensano il rinculo solo in parte;
- `match.ts`: soldati, armi, proiettili, danni, eliminazioni, classifica, punti di partenza nascosti.

Nel client: `game/battle.ts` (eventi → effetti, suoni, registro), `game/botView.ts` (bot animati),
`game/zoneView.ts` (muro della zona), `ui/results.ts` (fine partita).

## Quattroventi (il secondo gioco)
Pagina a parte (`client/quattroventi.html`, http://localhost:5173/quattroventi.html) sullo stesso motore: movimento, armi,
bot, suoni ed effetti sono quelli di Ultimo Fronte.
- **Regole** in `shared/src/arena/arena.ts`: tutti contro tutti, 4 minuti, si rinasce dopo 2,6 secondi. 100 punti per
  eliminazione, 50 in più alla testa, bonus per le serie. Dentro la burrasca i punti raddoppiano. I numeri sono in `ARENA`,
  la velocità in `ARENA_MOVEMENT`, i personaggi in `RUNNERS`.
- **Mappa** in `shared/src/maps/quattroventi/`: `island.ts` forma del terreno, `index.ts` pezzi, soffi, lava e raccolte,
  `mesh.ts` superficie colorata. `jetTo(da, a)` calcola il lancio; un test vola su ogni soffio e controlla dove si atterra.
- **Client** in `client/src/venti/`: `world.ts` cielo e animazioni, `arenaBattle.ts` partita, `hud.ts`, `menu.ts`, `main.ts`.
- **Blender**: `build_quattroventi.py` dopo `--` accetta `--pezzi`, `--personaggi` e `--mappa file.json --salva`. Il file json
  si crea con `pnpm --filter @uf/server exec tsx "$PWD/tools/blender/dump_quattroventi.ts" /tmp/quattroventi.json`.
- Per ora si gioca solo contro i bot: niente LAN.

## Multiplayer LAN

Sul PC che ospita, dalla cartella del progetto:

```bash
pnpm lan
```

Il comando prepara il gioco e avvia il server, che stampa gli indirizzi, ad esempio
`http://192.168.1.55:8080`. Chi è collegato alla stessa rete (stesso Wi-Fi o cavo) apre quell'indirizzo
nel browser, sceglie **Multiplayer LAN** e arriva nella sala d'attesa; chiunque può avviare la partita.
Fino a 12 soldati: i posti liberi vanno ai bot, con la difficoltà scelta in sala.
In sala si sceglie anche la modalità: **tutti contro tutti** oppure **squadre da 2, 3 o 4** (i giocatori umani
stanno nella stessa squadra, i bot formano le altre; niente fuoco amico, i compagni hanno il nome sopra la
testa e sono sulla minimappa, e chi viene eliminato segue un compagno).

Il server comprime i file (circa 9 MB da scaricare invece di 28) e dice al browser di tenerli: dalla seconda
volta il gioco si apre quasi subito.

> Il traffico in rete locale non è cifrato: non usare mai password vere.

Come funziona:

- il server (`server/src`) è **autoritativo**: fa girare la stessa partita del battle royale (movimento,
  armi, proiettili, danni, zona, bot) a 60 passi al secondo e manda 30 istantanee al secondo;
- il client (`client/src/net/netGame.ts`) **prevede** il proprio movimento con la stessa funzione del server,
  numera i comandi e, quando arriva un'istantanea, si riallinea e rigioca quelli non ancora confermati;
- gli altri soldati si vedono con 100 ms di ritardo, interpolati tra due istantanee;
- i messaggi tra i due sono descritti in `shared/src/net/protocol.ts`.

Se il Mac chiede di consentire le connessioni in entrata per "node", rispondere di sì, altrimenti gli
altri PC non riescono a collegarsi.

## Campagna
Progetto e copione stanno in `docs/campagna/`. Una missione è una scheda di soli dati in
`shared/src/campaign/missions/`: tratti, obiettivi (`reach`, `eliminate`, `hold`, `carry`), nemici, checkpoint e battute.
- `shared/src/campaign/director.ts` la esegue (logica pura, con i test in `shared/test/campaign.test.ts`);
- `client/src/campaign/game.ts` la mostra, dice le battute e salva i checkpoint nel browser;
- `emplacement.ts` dà il ritmo alle mitragliatrici (preavviso, raffica, pausa: tabella `RHYTHM`), `squad.ts` muove i compagni di riparo in riparo;
- ogni tratto ha un consiglio per chi gioca (`tip` nella scheda); quelli urgenti li sceglie `client/src/campaign/advice.ts`;
- `client/src/campaign/scenes.ts` contiene le scene (sbarco e chiusura): la partita si ferma, la scena muove telecamera e figure; nella scheda si accendono con `landing` e `closing`;
- per aggiungerne una: nuovo file accanto a `prova.ts`, poi la si mette in `missions/index.ts`.
  I test controllano da soli che gruppi e armi esistano.

## Pubblicazione su GitHub Pages
Il workflow `.github/workflows/pages.yml` si avvia a mano (Actions → Pages → Run workflow): prova i test,
compila e pubblica `client/dist`. Online ci sono campagna, poligono e battle royale contro i bot; il multiplayer
ha bisogno del server e resta in locale. La musica non viene pubblicata.
Per provare in locale la stessa versione:
```bash
UF_BASE=/ultimo-fronte/ VITE_STATIC=1 pnpm build
```

## Lingue
I testi si scrivono in italiano nel codice, dentro `tr('…')`; le traduzioni inglesi stanno in `client/src/i18n/en.json`,
con la frase italiana come chiave. Vale anche per i dati (obiettivi, consigli, nomi delle armi, battute del copione).
Se manca una traduzione, `pnpm test` dice quale (`shared/test/lingue.test.mjs`).

## Immagini di presentazione
La copertina e i modelli del README sono render veri, rifatti da `tools/blender/vetrina/`:
```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/blender/vetrina/copertina.py -- finale
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/blender/vetrina/modelli.py
```
