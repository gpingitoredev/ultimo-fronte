<a href="https://gpingitoredev.github.io/ultimo-fronte/"><img src="docs/immagini/en/copertina.jpg" alt="Ultimo Fronte. American soldiers advance across the beach between obstacles, a tank and an explosion. A project by Giuseppe Pingitore." width="100%"></a>

<div align="center">

### [▶ PLAY NOW IN YOUR BROWSER](https://gpingitoredev.github.io/ultimo-fronte/)

Nothing to install. No account. All you need is a computer, a keyboard and a mouse.

[![MIT license](https://img.shields.io/badge/license-MIT-ffc253?style=flat-square&labelColor=0a151d)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-0a151d?style=flat-square&logo=typescript)
![Three.js](https://img.shields.io/badge/Three.js-0a151d?style=flat-square&logo=threedotjs)
![Blender](https://img.shields.io/badge/Blender-0a151d?style=flat-square&logo=blender)
![Node.js](https://img.shields.io/badge/Node.js-0a151d?style=flat-square&logo=nodedotjs)

[The mission](#the-mission) · [The game](#the-game) · [The 3D models](#the-3d-models) · [How we made it](#how-we-made-it) · [Build your own](#build-your-own-game) · [Under the hood](#under-the-hood)

**English** · [Italiano](README.it.md)

</div>

<a id="the-mission"></a>
<img src="docs/immagini/en/b_missione.jpg" alt="The mission" width="100%">

> ## “Give everyone the chance to make a video game.”
> **Giuseppe Pingitore**

Making a 3D shooter used to take a team, years of study and a lot of money.
**Ultimo Fronte** (“Last Front”) exists to show that today you can start with an idea, a computer and an AI you can talk to.

This is more than a game. It’s **everything you need to remake it your way**: the code, the 3D models, the Blender scripts, the tests and the instructions that guide the AI step by step.

- **Look inside.** Every file is open, with comments in Italian.
- **Take it apart.** Change a weapon, a map, a mission.
- **Make it yours.** The code is MIT licensed: use it, change it, even sell it.

<a id="the-game"></a>
<img src="docs/immagini/en/b_gioco.jpg" alt="The game" width="100%">

## June 6, 1944. The ramp drops.

<img src="docs/immagini/en/clip_sbarco.webp" alt="Animation: the squad stands in the landing craft, the ramp drops, you plunge underwater" width="100%">

You are Tom, 29th Division. Ahead of you are Omaha Beach, five machine guns, and five squadmates who are counting on you.

<table>
<tr>
<td width="50%" valign="top"><img src="docs/immagini/en/clip_spiaggia.webp" alt="Running between obstacles under fire" width="100%"><br><sub><b>From cover to cover</b><br>Machine guns give a warning before they hit. Read the rhythm, then run.</sub></td>
<td width="50%" valign="top"><img src="docs/immagini/en/clip_varco.webp" alt="The wall blows open" width="100%"><br><sub><b>Open the breach</b><br>Cover the man placing the charge, then get across.</sub></td>
</tr>
</table>

<table>
<tr>
<td width="33%" valign="top"><img src="docs/immagini/en/gioco_mira.jpg" alt="Aiming at the gun pits from the wall" width="100%"><br><sub><b>Aim and return fire</b><br>Red markers show who is shooting.</sub></td>
<td width="33%" valign="top"><img src="docs/immagini/en/gioco_trincea.jpg" alt="The trench at the top of the bluff" width="100%"><br><sub><b>Take the top</b><br>Trenches, minefield signs, then silence.</sub></td>
<td width="33%" valign="top"><img src="docs/immagini/en/gioco_lettera.jpg" alt="The beach seen from above" width="100%"><br><sub><b>The letter</b><br>The ending, with the true facts of that day.</sub></td>
</tr>
</table>


### Four ways to play

| | |
|---|---|
| **Campaign** | Mission 1, *Dog Green*: the landing, a squad that moves with you, voiced dialogue, checkpoints and saves. More missions are coming. |
| **Battle royale** | You against 11 bots in a Norman village, with a shrinking zone. Three difficulty levels. |
| **LAN multiplayer** | Up to 12 people on the same network, free-for-all or in teams. You host it from your own computer. |
| **Firing range** | The whole map, free to roam, to try weapons and movement. |

<table>
<tr>
<td width="50%" valign="top"><img src="docs/immagini/en/clip_villaggio.webp" alt="A firefight between the village houses" width="100%"><br><sub><b>Battle royale</b><br>Bots see and hear like you do. They don’t cheat.</sub></td>
<td width="50%" valign="top"><img src="docs/immagini/en/gioco_menu.jpg" alt="The game menu" width="100%"><br><sub><b>The menu</b><br>Even the interface is homemade.</sub></td>
</tr>
</table>


> The game is in **English and Italian**: it follows your browser’s language, and you can switch with **IT / EN** at the top of the menu. Voices are in Italian, with English subtitles.

### And a second game: Quattroventi

Same engine, another world. An island floating above the clouds where ice, desert, jungle and lava meet: four characters, jets of air that throw you from one land to the next, and a storm that doubles your points. Four-minute matches against 11 bots. Open it from the menu, bottom right.

<table><tr>
<td width="50%"><img src="docs/immagini/quattroventi_ghiaccio.jpg" alt="Quattroventi: the island seen from the glacier" width="100%"></td>
<td width="50%"><img src="docs/immagini/quattroventi_vulcano.jpg" alt="Quattroventi: flying toward the volcano" width="100%"></td>
</tr></table>

### A world to explore

<img src="docs/immagini/mappa_villaggio.jpg" alt="The Norman village seen from above" width="100%">

<table>
<tr>
<td width="33%" valign="top"><img src="docs/immagini/mappa_e.jpg" alt="The beach with its pier" width="100%"><br><sub><b>The coast</b></sub></td>
<td width="33%" valign="top"><img src="docs/immagini/mappa_g.jpg" alt="The church and the houses" width="100%"><br><sub><b>The village</b></sub></td>
<td width="33%" valign="top"><img src="docs/immagini/mappa_f.jpg" alt="The beach at sunset" width="100%"><br><sub><b>The evening</b></sub></td>
</tr>
</table>


<a id="the-3d-models"></a>
<img src="docs/immagini/en/b_modelli.jpg" alt="The 3D models" width="100%">

## Built one by one

<img src="docs/immagini/en/modelli.jpg" alt="Twelve models from the game: tank, landing craft, casemate, villa, gun pit, obstacles, bunker, truck, wreck, sandbags, apple tree" width="100%">

<img src="docs/immagini/en/armi.jpg" alt="The ten Series 44 weapons" width="100%">

<img src="docs/immagini/en/soldati.jpg" alt="The three soldiers: American, German and Soviet" width="100%">

<img src="docs/immagini/en/mirini.jpg" alt="The five types of crosshair" width="100%">

> Everything in these sheets is original. The game also includes a second arsenal of **40 weapons by [Quaternius](https://quaternius.com)**, free to use (CC0). Full credits are in [CREDITS.md](CREDITS.md).

<a id="how-we-made-it"></a>
<img src="docs/immagini/en/b_lavoro.jpg" alt="How we made it" width="100%">

## From clay to the battlefield

<img src="docs/immagini/en/processo.jpg" alt="The same models as a rough shape, a polygon mesh, in color and in the game" width="100%">

### Inside Blender

The soldiers, the map and the props come from **Python scripts**: change a number, run the script again, and the model is updated. These are the project’s own files, open in Blender.

<img src="docs/immagini/blender_edit.jpg" alt="Blender in edit mode: the polygon mesh of the soldiers" width="100%">

<table>
<tr>
<td width="50%" valign="top"><img src="docs/immagini/blender_personaggi.jpg" alt="The three soldiers in Blender" width="100%"><br><sub><b>The characters</b><br>Three uniforms on the same 19-bone skeleton.</sub></td>
<td width="50%" valign="top"><img src="docs/immagini/blender_armi.jpg" alt="The weapon sheet in Blender" width="100%"><br><sub><b>Series 44</b><br>Ten fictional weapons in a single file.</sub></td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top"><img src="docs/immagini/blender_arma_edit.jpg" alt="The Bocage carbine in edit mode" width="100%"><br><sub><b>The Bocage mesh</b><br>Few polygons, placed where they show.</sub></td>
<td width="50%" valign="top"><img src="docs/immagini/blender_costa.jpg" alt="The coast and its lighthouse in Blender" width="100%"><br><sub><b>The coast</b><br>Pier, rocks, lighthouse and shoreline.</sub></td>
</tr>
</table>


### Inside the game

<img src="docs/immagini/en/gioco_armeria.jpg" alt="The in-game armory" width="100%">

| The work behind it | |
|---|---|
| **About 20,000** | lines of TypeScript across game, server and tests |
| **About 5,700** | lines of Python that generate the models in Blender |
| **110** | automated tests for rules, maps, weapons and missions |
| **3** | maps: Normandy, Dog Green and an Italian village |
| **12** | animations shared by all soldiers |
| **35** | voiced lines, with synthetic voices for fictional characters |

<a id="build-your-own-game"></a>
<img src="docs/immagini/en/b_crea.jpg" alt="Build your own game" width="100%">

<img src="docs/immagini/en/flusso.jpg" alt="From idea to game in five steps: you describe, AI writes, Blender models, tests check, you play" width="100%">

## Get started in five minutes

You need [Node.js](https://nodejs.org) 20 or later and [pnpm](https://pnpm.io). You only need [Blender](https://www.blender.org) to create or change models.

```bash
git clone https://github.com/gpingitoredev/ultimo-fronte.git
cd ultimo-fronte
pnpm install
pnpm dev
```

The game opens at **http://localhost:5173**.

## Then call in your AI

From the project folder, start the agent you prefer in your terminal:

| Agent | Command | How it finds the instructions |
|---|---|---|
| **Claude Code** | `claude` | Reads `CLAUDE.md` and picks up the skills by itself |
| **GPT with Codex CLI** | `codex` | Reads `AGENTS.md`, which points it to the skills |

Then talk to it the way you would talk to a person:

> *“Create a night mission where the squad has to take a bridge.”*
>
> *“Make me a Norman windmill in Blender, and show it to me before you put it on the map.”*
>
> *“This carbine kicks too much. Make it softer.”*

### The skills in this project

A skill is a recipe. It tells the AI what to do, in what order, and what to check at the end. The recipes are written in Italian; you can talk to your agent in your own language.

| Skill | What it’s for |
|---|---|
| [`nuova-missione`](.claude/skills/nuova-missione/SKILL.md) | **New mission:** stages, objectives, squadmates, dialogue |
| [`nuova-arma`](.claude/skills/nuova-arma/SKILL.md) | **New weapon:** add one, or tune how it behaves |
| [`nuovo-modello`](.claude/skills/nuovo-modello/SKILL.md) | **New model:** build a 3D object in Blender, with collisions |
| [`nuovo-suono`](.claude/skills/nuovo-suono/SKILL.md) | **New sound:** add recordings, voices and music |
| [`pubblica`](.claude/skills/pubblica/SKILL.md) | **Publish:** check everything and put the game online |

### The most important advice

**You decide, AI does the work.** Ask it to show you previews, to test what it makes and to explain why. Then play it yourself. If something doesn’t convince you, say so and have it done again. That’s how this game was made.

<a id="under-the-hood"></a>
<img src="docs/immagini/en/b_tecnica.jpg" alt="Under the hood" width="100%">

| Part | Technology | What it does |
|---|---|---|
| Graphics | [Three.js](https://threejs.org) | Light, shadows, sea, smoke |
| Physics | [Rapier](https://rapier.rs) | Collisions and movement |
| Language | [TypeScript](https://www.typescriptlang.org), [Vite](https://vite.dev) | One language for both game and server |
| Network | Node.js and WebSocket | The server decides, the client predicts |
| Models | [Blender](https://www.blender.org) and Python | Shapes, textures, collisions and animations |

```text
shared/   the rules of the game: movement, weapons, bots, maps, campaign (and the tests)
client/   everything you see and hear
server/   local network matches
tools/    Blender and audio scripts
docs/     technical guide, campaign design, previews
```

```bash
pnpm test        # check the rules
pnpm typecheck   # check the code
pnpm lan         # host multiplayer on your network
```

**Go deeper** (in Italian): [technical guide](docs/GUIDA.md) · [campaign design](docs/campagna/PROGETTO.md) · [script](docs/campagna/COPIONE.md) · [credits](CREDITS.md)

## Get involved

Every contribution is welcome: an idea, a bug report, a model, a mission.
[Open an issue](https://github.com/gpingitoredev/ultimo-fronte/issues), or fork the project and send your change. If you like it, **leave a star**: it helps other people find it.

## License

The **code** is open source under the [MIT license](LICENSE). Some **assets** have their own terms: the sounds come from Pixabay and can’t be redistributed on their own, and the voices follow the terms of the services that generated them. Details are in [CREDITS.md](CREDITS.md). Music is not included.

The game tells historical events through fictional characters. It contains no extremist symbols and does not glorify war.

<br>

<img src="docs/immagini/en/firma.jpg" alt="Created and directed by Giuseppe Pingitore. Ultimo Fronte, open source, MIT license, 2026." width="100%">
