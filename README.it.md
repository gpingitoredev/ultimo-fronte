<a href="https://gpingitoredev.github.io/ultimo-fronte/"><img src="docs/immagini/copertina.jpg" alt="Ultimo Fronte. Soldati americani avanzano sulla spiaggia tra ostacoli, un carro armato e un’esplosione. Un progetto di Giuseppe Pingitore." width="100%"></a>

<div align="center">

### [▶ GIOCA ADESSO, NEL BROWSER](https://gpingitoredev.github.io/ultimo-fronte/)

Niente da installare. Niente account. Servono un computer, una tastiera e un mouse.

[![Licenza MIT](https://img.shields.io/badge/licenza-MIT-ffc253?style=flat-square&labelColor=0a151d)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-0a151d?style=flat-square&logo=typescript)
![Three.js](https://img.shields.io/badge/Three.js-0a151d?style=flat-square&logo=threedotjs)
![Blender](https://img.shields.io/badge/Blender-0a151d?style=flat-square&logo=blender)
![Node.js](https://img.shields.io/badge/Node.js-0a151d?style=flat-square&logo=nodedotjs)

[La missione](#la-missione) · [Il gioco](#il-gioco) · [I modelli 3D](#i-modelli-3d) · [Come l’abbiamo fatto](#come-labbiamo-fatto) · [Crea il tuo](#crea-il-tuo-gioco) · [Tecnica](#sotto-il-cofano)

[English](README.md) · **Italiano**

</div>

<a id="la-missione"></a>
<img src="docs/immagini/b_missione.jpg" alt="La missione" width="100%">

> ## «Dare a tutti la possibilità di sviluppare un videogioco.»
> **Giuseppe Pingitore**

Fino a ieri, per fare uno sparatutto 3D servivano una squadra, anni di studio e tanti soldi.
**Ultimo Fronte** è nato per dimostrare che oggi si può partire da un’idea, un computer e un’intelligenza artificiale con cui parlare.

Qui non trovi solo un gioco. Trovi **tutto quello che serve per rifarlo a modo tuo**: il codice, i modelli 3D, gli script di Blender, i test e le istruzioni che guidano l’intelligenza artificiale passo dopo passo.

- **Guardalo.** Ogni file è aperto e commentato in italiano.
- **Smontalo.** Cambia un’arma, una mappa, una missione.
- **Rifallo tuo.** La licenza del codice è MIT: puoi usarlo, modificarlo e anche venderlo.

<a id="il-gioco"></a>
<img src="docs/immagini/b_gioco.jpg" alt="Il gioco" width="100%">

## 6 giugno 1944. La rampa si apre.

<img src="docs/immagini/clip_sbarco.webp" alt="Animazione: la squadra in piedi nella barca, la rampa cade, si finisce sott’acqua" width="100%">

Sei Tom, 29ª Divisione. Davanti a te ci sono la spiaggia di Omaha, cinque mitragliatrici e cinque compagni che contano su di te.

<table>
<tr>
<td width="50%" valign="top"><img src="docs/immagini/clip_spiaggia.webp" alt="Corsa tra gli ostacoli sotto il fuoco" width="100%"><br><sub><b>Di riparo in riparo</b><br>Le mitragliatrici avvisano prima di colpire. Leggi il ritmo, poi corri.</sub></td>
<td width="50%" valign="top"><img src="docs/immagini/clip_varco.webp" alt="Il muro salta in aria" width="100%"><br><sub><b>Apri il varco</b><br>Copri il compagno che piazza la carica, poi attraversa.</sub></td>
</tr>
</table>

<table>
<tr>
<td width="33%" valign="top"><img src="docs/immagini/gioco_mira.jpg" alt="Mira verso le postazioni dal muro" width="100%"><br><sub><b>Mira e rispondi</b><br>I segni rossi mostrano chi spara.</sub></td>
<td width="33%" valign="top"><img src="docs/immagini/gioco_trincea.jpg" alt="La trincea in cima alla scarpata" width="100%"><br><sub><b>Prendi la cima</b><br>Trincee, cartelli delle mine e poi silenzio.</sub></td>
<td width="33%" valign="top"><img src="docs/immagini/gioco_lettera.jpg" alt="La spiaggia vista dall’alto" width="100%"><br><sub><b>La lettera</b><br>Il finale, con i fatti veri di quel giorno.</sub></td>
</tr>
</table>


### Quattro modi di giocare

| | |
|---|---|
| **Campagna** | Missione 1, *Dog Green*: sbarco, squadra che si muove con te, dialoghi recitati, checkpoint e salvataggio. Altre missioni in arrivo. |
| **Battle royale** | Tu contro 11 bot in un villaggio normanno, con la zona che si stringe. Tre livelli di difficoltà. |
| **Multiplayer LAN** | Fino a 12 persone sulla stessa rete, tutti contro tutti o a squadre. Si avvia dal proprio computer. |
| **Poligono** | Tutta la mappa libera, per provare armi e movimenti. |

<table>
<tr>
<td width="50%" valign="top"><img src="docs/immagini/clip_villaggio.webp" alt="Scontro tra le case del villaggio" width="100%"><br><sub><b>Battle royale</b><br>I bot vedono e sentono come te: non barano.</sub></td>
<td width="50%" valign="top"><img src="docs/immagini/gioco_menu.jpg" alt="Il menu del gioco" width="100%"><br><sub><b>Il menu</b><br>Anche l’interfaccia è fatta in casa.</sub></td>
</tr>
</table>


> Il gioco è in **italiano e inglese**: segue la lingua del browser e si cambia con **IT / EN** in cima al menu. Le voci sono in italiano.

### E un secondo gioco: Quattroventi

Lo stesso motore, un altro mondo. Un’isola sospesa sulle nuvole dove si incontrano ghiaccio, deserto, giungla e lava: quattro personaggi, soffi d’aria che ti lanciano da un territorio all’altro e una burrasca che raddoppia i punti. Partite da quattro minuti contro 11 bot. Si apre dal menu, in basso a destra.

<table><tr>
<td width="50%"><img src="docs/immagini/quattroventi_ghiaccio.jpg" alt="Quattroventi: l’isola vista dal ghiacciaio" width="100%"></td>
<td width="50%"><img src="docs/immagini/quattroventi_vulcano.jpg" alt="Quattroventi: in volo verso il vulcano" width="100%"></td>
</tr></table>

### Un mondo da esplorare

<img src="docs/immagini/mappa_villaggio.jpg" alt="Il villaggio normanno visto dall’alto" width="100%">

<table>
<tr>
<td width="33%" valign="top"><img src="docs/immagini/mappa_e.jpg" alt="La spiaggia con il pontile" width="100%"><br><sub><b>La costa</b><br></sub></td>
<td width="33%" valign="top"><img src="docs/immagini/mappa_g.jpg" alt="La chiesa e le case" width="100%"><br><sub><b>Il villaggio</b><br></sub></td>
<td width="33%" valign="top"><img src="docs/immagini/mappa_f.jpg" alt="La spiaggia al tramonto" width="100%"><br><sub><b>La sera</b><br></sub></td>
</tr>
</table>


<a id="i-modelli-3d"></a>
<img src="docs/immagini/b_modelli.jpg" alt="I modelli 3D" width="100%">

## Costruiti uno per uno

<img src="docs/immagini/modelli.jpg" alt="Dodici modelli del gioco: carro, mezzo da sbarco, casamatta, villa, postazione, ostacoli, bunker, autocarro, relitto, sacchi, melo" width="100%">

<img src="docs/immagini/armi.jpg" alt="Le dieci armi della Serie 44" width="100%">

<img src="docs/immagini/soldati.jpg" alt="I tre soldati: americano, tedesco e sovietico" width="100%">

<img src="docs/immagini/mirini.jpg" alt="I cinque tipi di mirino" width="100%">

> Tutto quello che vedi in queste tavole è originale. Nel gioco trovi anche un secondo arsenale di **40 armi di [Quaternius](https://quaternius.com)**, libere (CC0). Chi ha fatto cosa è scritto in [CREDITS.md](CREDITS.md).

<a id="come-labbiamo-fatto"></a>
<img src="docs/immagini/b_lavoro.jpg" alt="Come l’abbiamo fatto" width="100%">

## Dall’argilla al campo di battaglia

<img src="docs/immagini/processo.jpg" alt="Gli stessi modelli come forma grezza, rete di poligoni, colore e nel gioco" width="100%">

### Dentro Blender

I soldati, la mappa e gli oggetti nascono da **script Python**: si cambia un numero, si rilancia e il modello è aggiornato. Questi sono i file del progetto, aperti in Blender.

<img src="docs/immagini/blender_edit.jpg" alt="Blender in modifica: la rete di poligoni dei soldati" width="100%">

<table>
<tr>
<td width="50%" valign="top"><img src="docs/immagini/blender_personaggi.jpg" alt="I tre soldati in Blender" width="100%"><br><sub><b>I personaggi</b><br>Tre uniformi sullo stesso scheletro di 19 ossa.</sub></td>
<td width="50%" valign="top"><img src="docs/immagini/blender_armi.jpg" alt="La tavola delle armi in Blender" width="100%"><br><sub><b>La Serie 44</b><br>Dieci armi di fantasia in un solo file.</sub></td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top"><img src="docs/immagini/blender_arma_edit.jpg" alt="La carabina Bocage in modifica" width="100%"><br><sub><b>La rete della Bocage</b><br>Pochi poligoni, messi dove si vedono.</sub></td>
<td width="50%" valign="top"><img src="docs/immagini/blender_costa.jpg" alt="La costa con il faro in Blender" width="100%"><br><sub><b>La costa</b><br>Pontile, scogli, faro e battigia.</sub></td>
</tr>
</table>


### Dentro il gioco

<img src="docs/immagini/gioco_armeria.jpg" alt="L’armeria del gioco" width="100%">

| Il lavoro che c’è dietro | |
|---|---|
| **Circa 20.000** | righe di TypeScript tra gioco, server e test |
| **Circa 5.700** | righe di Python che generano i modelli in Blender |
| **110** | test automatici su regole, mappe, armi e missioni |
| **3** | mappe: Normandia, Dog Green e un borgo italiano |
| **12** | animazioni condivise dai soldati |
| **35** | battute recitate, con voci sintetiche di personaggi inventati |

<a id="crea-il-tuo-gioco"></a>
<img src="docs/immagini/b_crea.jpg" alt="Crea il tuo gioco" width="100%">

<img src="docs/immagini/flusso.jpg" alt="Dall’idea al gioco in cinque passi: racconti, l’IA scrive, Blender modella, i test controllano, tu giochi" width="100%">

## Parti in cinque minuti

Servono [Node.js](https://nodejs.org) 20 o più recente e [pnpm](https://pnpm.io). [Blender](https://www.blender.org) serve solo per creare o cambiare i modelli.

```bash
git clone https://github.com/gpingitoredev/ultimo-fronte.git
cd ultimo-fronte
pnpm install
pnpm dev
```

Il gioco si apre su **http://localhost:5173**.

## Poi chiama la tua intelligenza artificiale

Dalla cartella del progetto apri l’agente che preferisci nel terminale:

| Agente | Comando | Come trova le istruzioni |
|---|---|---|
| **Claude Code** | `claude` | Legge `CLAUDE.md` e riconosce da solo le skill |
| **GPT con Codex CLI** | `codex` | Legge `AGENTS.md`, che gli indica le skill |

E parla come parleresti a una persona:

> *«Crea una missione notturna in cui la squadra deve prendere un ponte.»*
>
> *«Fammi un mulino normanno in Blender e mostramelo prima di metterlo nella mappa.»*
>
> *«Questa carabina rincula troppo. Rendila più dolce.»*

### Le skill di questo progetto

Una skill è una ricetta: dice all’intelligenza artificiale che cosa fare, in quale ordine e che cosa controllare alla fine.

| Skill | A cosa serve |
|---|---|
| [`nuova-missione`](.claude/skills/nuova-missione/SKILL.md) | Scrivere una missione: tratti, obiettivi, compagni, dialoghi |
| [`nuova-arma`](.claude/skills/nuova-arma/SKILL.md) | Aggiungere un’arma o regolarne il comportamento |
| [`nuovo-modello`](.claude/skills/nuovo-modello/SKILL.md) | Creare un oggetto 3D in Blender, con le collisioni |
| [`nuovo-suono`](.claude/skills/nuovo-suono/SKILL.md) | Inserire registrazioni, voci e musica |
| [`pubblica`](.claude/skills/pubblica/SKILL.md) | Controllare tutto e mettere online il gioco |

### Il consiglio più importante

**Tu decidi, l’intelligenza artificiale esegue.** Chiedile di mostrarti le anteprime, di provare quello che fa e di spiegarti il perché. Poi gioca tu: se una cosa non ti convince, dillo e falla rifare. Questo gioco è nato così.

<a id="sotto-il-cofano"></a>
<img src="docs/immagini/b_tecnica.jpg" alt="Sotto il cofano" width="100%">

| Parte | Tecnologia | Che cosa fa |
|---|---|---|
| Grafica | [Three.js](https://threejs.org) | Luci, ombre, mare, fumo |
| Fisica | [Rapier](https://rapier.rs) | Collisioni e movimento |
| Linguaggio | [TypeScript](https://www.typescriptlang.org), [Vite](https://vite.dev) | Un solo linguaggio per gioco e server |
| Rete | Node.js e WebSocket | Il server decide, il gioco prevede |
| Modelli | [Blender](https://www.blender.org) e Python | Forme, texture, collisioni e animazioni |

```text
shared/   le regole del gioco: movimento, armi, bot, mappe, campagna (e i test)
client/   quello che si vede e si sente
server/   le partite in rete locale
tools/    gli script di Blender e dei suoni
docs/     guida tecnica, progetto della campagna, anteprime
```

```bash
pnpm test        # controlla le regole
pnpm typecheck   # controlla il codice
pnpm lan         # avvia il multiplayer sulla tua rete
```

**Per approfondire:** [guida tecnica](docs/GUIDA.md) · [progetto della campagna](docs/campagna/PROGETTO.md) · [copione](docs/campagna/COPIONE.md) · [crediti](CREDITS.md)

## Partecipa

Ogni contributo è benvenuto: un’idea, un errore trovato, un modello, una missione.
[Apri una segnalazione](https://github.com/gpingitoredev/ultimo-fronte/issues) oppure fai un fork e manda la tua modifica. Se il progetto ti piace, **lascia una stella**: aiuta altre persone a trovarlo.

## Licenza

Il **codice** è aperto con licenza [MIT](LICENSE). Alcune **risorse** hanno condizioni proprie: i suoni vengono da Pixabay e non si possono ridistribuire da soli, e le voci seguono i termini dei servizi che le hanno generate. I dettagli sono in [CREDITS.md](CREDITS.md). La musica non è inclusa.

Il gioco racconta fatti storici con personaggi inventati. Non contiene simboli estremisti e non esalta la guerra.

<br>

<img src="docs/immagini/firma.jpg" alt="Ideato e diretto da Giuseppe Pingitore. Ultimo Fronte, codice aperto, licenza MIT, 2026." width="100%">
