---
name: nuovo-suono
description: Aggiunge o cambia suoni e voci di Ultimo Fronte partendo da registrazioni vere. Usala quando si parla di spari, passi, effetti sonori, voci o musica.
---

# Nuovo suono

Regola: spari, passi, clic e impatti sono **registrazioni vere**, non suoni sintetici. Generati restano solo vento, mare e schizzi.

## Effetti
1. Metti la registrazione in `assets/audio/sfx/` (la cartella non va su GitHub: le registrazioni originali restano a te).
2. Controlla che la licenza permetta l'uso e scrivila in `CREDITS.md`.
3. Aggiungi il suono al banco in `tools/audio/build_samples.mjs`: da quale file, in che punto, quanto dura, a quale velocità. Per le raffiche metti più varianti.
4. Rigenera (serve `ffmpeg`, e servono tutte le registrazioni citate nel banco):
   ```bash
   node tools/audio/build_samples.mjs
   ```
5. Fallo suonare da `client/src/audio/sfx.ts`.

## Voci
Un file per battuta, `client/public/voce/<id>.mp3`, con lo stesso `id` di `client/src/campaign/copione.json`. Mai imitare la voce di persone vere.

## Musica
Non pubblicarla se la licenza non lo permette. Se il file manca, il gioco continua in silenzio.

Non puoi giudicare un suono senza ascoltarlo: chiedi sempre a chi gioca.
