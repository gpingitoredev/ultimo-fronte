---
name: pubblica
description: Controlla, salva su GitHub e pubblica online Ultimo Fronte (GitHub Pages). Usala quando si chiede di pubblicare, mettere online, fare commit o push.
---

# Pubblicare

1. Controlla: `pnpm typecheck && pnpm test && pnpm build`. Se qualcosa fallisce, fermati e dillo.
2. Prova nel gioco quello che è cambiato.
3. `git status`: aggiungi solo i file di questa modifica. Mai chiavi, password, musica o registrazioni originali.
4. Commit in italiano: una riga che dice che cosa cambia per chi gioca. Poi `git push`, solo se è stato chiesto.
5. Sito, in un fork: attiva Pages (Settings → Pages → Source: GitHub Actions), poi
   ```bash
   gh workflow run pages.yml
   gh run watch
   ```
6. Apri il sito e controlla che sia la versione nuova.

Il sito è fatto di sole pagine: il multiplayer ha bisogno del server (`pnpm lan`) e lì non c'è.
