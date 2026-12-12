# Istruzioni per gli agenti (Claude Code, Codex e altri)

Ultimo Fronte è uno sparatutto 3D per browser: TypeScript, Vite, Three.js, Rapier, Node.js. Ideato da Giuseppe Pingitore.

## Dove sta cosa
- `shared/` logica pura (movimento, armi, bot, mappe, campagna) e test. Niente grafica.
- `client/` grafica, suoni, interfaccia. `server/` partite in rete locale.
- `tools/blender/` script che generano i modelli. `docs/GUIDA.md` guida tecnica.

## Skill
Le procedure stanno in `.claude/skills/<nome>/SKILL.md`. Claude Code le trova da solo; gli altri agenti devono aprire e seguire quella adatta:
`nuova-missione`, `nuova-arma`, `nuovo-modello`, `nuovo-suono`, `pubblica`.

## Regole
- Codice leggibile, commenti in italiano: chi legge sta imparando.
- Ogni testo a schermo passa da `tr('frase in italiano')` e ha la traduzione in `client/src/i18n/en.json` (un test lo controlla).
- Regole di gioco in `shared/`, con un test. Simulazione a 60 passi al secondo fissi.
- Prima di dire che funziona: `pnpm typecheck && pnpm test`, e una prova nel gioco.
- Mostra i modelli nuovi prima di usarli. Chiedi a una persona di giudicare suoni, aspetto e sensazione del mouse.
- Niente simboli estremisti, niente copie da altri giochi o film. I fatti storici vanno verificati.
- Ogni risorsa esterna va in `CREDITS.md` con la licenza.
