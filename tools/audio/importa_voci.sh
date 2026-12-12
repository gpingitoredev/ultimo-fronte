#!/bin/zsh
# Porta le voci nel gioco: client/public/voce/<id>.mp3, tutte allo stesso volume, senza silenzi ai bordi.
# I file nascono in una cartella a parte (../WW2-voci): dialoghi/ = voci locali, google/ = racconto.
# Se una battuta c'è in entrambe, vale quella di google/.
da=${1:+${1:A}}
cd "${0:A:h}/../.."
: ${da:=../WW2-voci}
mkdir -p client/public/voce
for f in $da/dialoghi/*.wav(N) $da/google/*.wav(N); do
  id=${f:t:r}
  ffmpeg -v error -y -i "$f" -af "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.12,areverse,loudnorm=I=-17:TP=-1.5:LRA=9" \
    -ar 24000 -ac 1 -c:a libmp3lame -q:a 4 -map_metadata -1 "client/public/voce/$id.mp3"
done
ls client/public/voce | wc -l
