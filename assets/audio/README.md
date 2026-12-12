# Audio

Metti qui la musica (non viene salvata su git):

| File | Quando suona |
|---|---|
| `music/lobby.mp3` | menu / schermata iniziale |
| `music/battle_1.mp3`, `music/battle_2.mp3` | durante la partita (si alternano) |

Formati: mp3 o ogg. Se un file manca, il gioco funziona lo stesso in silenzio.
Per cambiare quale brano suona dove basta rinominare i file.

## Effetti sonori (`sfx/`)
Registrazioni originali (Pixabay, vedi CREDITS.md). Il gioco non le usa direttamente:
`node tools/audio/build_samples.mjs` le taglia, le unisce e crea `client/public/suoni/`.

| File | Uso |
|---|---|
| `pistol_shot.mp3`, `pistol_shot_reverb.mp3` | pistole; rallentate, il corpo di revolver e fucili a pompa |
| `rifle_shot_echo.mp3` | fucili, precisione, fucili a pompa |
| `smg_burst.mp3` | mitra: i colpi più netti della raffica, uno per uno |
| `gun_cock.mp3`, `gun_load.mp3` | pompa, otturatore, ricarica, scatti e clic |
| `headshot_ding.mp3`, `body_hit.mp3` | colpi a segno |
| `steps_concrete.mp3`, `steps_sand.mp3`, `step_dirt.mp3` | passi e impatti |
