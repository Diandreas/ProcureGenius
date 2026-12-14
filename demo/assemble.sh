#!/usr/bin/env bash
# Assemblage de la vidéo de démonstration Procura Santé.
#
#   bash demo/assemble.sh [--burn] [--out DOSSIER] [--in DOSSIER]
#
# 1. Vidéo : convertit la capture de record_demo.js en MP4 H.264 1080p, 30 i/s
#    (images horodatées de frames/ + frames.json, ou demo_raw.webm), calée sur
#    le début de la scène 01 et coupée à la durée totale de scenes.json.
#    -> procura_sante_demo.mp4
# 2. Sous-titres : génère demo/procura_sante_demo.srt à partir des textes et des
#    horaires de scenes.json (une scène = quelques sous-titres de 2 lignes max).
# 3. Voix : si des fichiers demo/voix/scene_XX.mp3 existent, chacun est posé au
#    début de sa scène (adelay + amix), le volume est normalisé (loudnorm, -16 LUFS)
#    et le tout est mixé avec la vidéo.
#    -> procura_sante_demo_voix.mp4
# Option --burn : incruste aussi les sous-titres -> procura_sante_demo_soustitres.mp4
# Option --force : réencode la vidéo même si procura_sante_demo.mp4 est déjà à jour
#                  (sinon elle est réutilisée : ajouter les voix ne prend que quelques secondes).
#
# Variables : FFMPEG (défaut /usr/bin/ffmpeg), DEMO_OUT (dossier de capture, défaut demo/out),
#             VIDEO_OUT (dossier des vidéos produites, défaut = DEMO_OUT).
set -euo pipefail

DEMO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FFMPEG="${FFMPEG:-/usr/bin/ffmpeg}"
FFPROBE="${FFPROBE:-$(dirname "$FFMPEG")/ffprobe}"
IN="${DEMO_OUT:-$DEMO/out}"
OUTDIR="${VIDEO_OUT:-}"
BURN=0
FORCE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --burn) BURN=1 ;;
    --force) FORCE=1 ;;
    --out) OUTDIR="$2"; shift ;;
    --in) IN="$2"; shift ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) echo "Option inconnue : $1" >&2; exit 2 ;;
  esac
  shift
done
OUTDIR="${OUTDIR:-$IN}"
mkdir -p "$OUTDIR"
WORK="$IN/assemble_tmp"
mkdir -p "$WORK"

TOTAL=$(python3 -c "import json;print(json.load(open('$DEMO/scenes.json'))['total_duration'])")
MP4="$OUTDIR/procura_sante_demo.mp4"
SRT="$DEMO/procura_sante_demo.srt"
echo "Durée prévue : ${TOTAL} s"

# ------------------------------------------------------------------ 1. vidéo
CAPTURE="$IN/frames.json"; [ -f "$CAPTURE" ] || CAPTURE="$IN/demo_raw.webm"
if [ "$FORCE" = 0 ] && [ -f "$MP4" ] && [ -f "$CAPTURE" ] && [ "$MP4" -nt "$CAPTURE" ]; then
  echo "Vidéo déjà à jour, réutilisée : $MP4 (--force pour la réencoder)"
elif [ -f "$IN/frames.json" ]; then
  echo "Capture image par image : $IN/frames.json"
  python3 - "$IN" "$WORK/frames.ffconcat" "$TOTAL" <<'PY'
import json, sys, os
src, dst, total = sys.argv[1], sys.argv[2], float(sys.argv[3])
m = json.load(open(os.path.join(src, 'frames.json')))
# Coupes : temps de chargement figé sous le voile, retirés au montage (record_demo.js
# a déjà décalé l'horloge des scènes d'autant). Les heures des images sont ramenées
# sur une horloge continue, les images tombées dans une coupe sont écartées.
cuts = sorted(m.get('cuts', []))
def shift(ts):
    d = 0.0
    for a, b in cuts:
        if ts >= b:
            d += b - a
        elif ts > a:
            return None
    return ts - d
fr = []
for name, ts in m['frames']:
    t2 = shift(ts)
    if t2 is not None:
        fr.append([name, t2])
t0 = m['t0']
end = min(shift(m['end']) or m['end'], t0 + total)
if cuts:
    print(f"  {len(cuts)} coupe(s) de chargement, {sum(b - a for a, b in cuts):.1f} s retirées")
# première image : la dernière reçue avant t0 (ou la toute première)
k = 0
for i, (_, ts) in enumerate(fr):
    if ts <= t0:
        k = i
L = ['ffconcat version 1.0']
kept = [f for f in fr[k:] if f[1] < end]
for i, (name, ts) in enumerate(kept):
    start = max(ts, t0)
    nxt = kept[i + 1][1] if i + 1 < len(kept) else end
    d = max(0.0, nxt - start)
    if d <= 0:
        continue
    L.append(f"file '{os.path.join(src, 'frames', name)}'")
    L.append(f"duration {d:.4f}")
L.append(f"file '{os.path.join(src, 'frames', kept[-1][0])}'")
open(dst, 'w').write('\n'.join(L) + '\n')
print(f"  {len(kept)} images, {end - t0:.2f} s")
PY
  "$FFMPEG" -hide_banner -loglevel error -y -f concat -safe 0 -i "$WORK/frames.ffconcat" \
    -vf "fps=30,scale=1920:1080:flags=lanczos,format=yuv420p" -t "$TOTAL" \
    -c:v libx264 -preset medium -crf 18 -tune stillimage -r 30 -movflags +faststart "$MP4"
elif [ -f "$IN/demo_raw.webm" ]; then
  echo "Capture recordVideo : $IN/demo_raw.webm"
  # Début de la scène 01 = fin de l'écran noir posé par record_demo.js.
  LEAD=$("$FFMPEG" -hide_banner -i "$IN/demo_raw.webm" -t 30 -vf "blackdetect=d=0.2:pix_th=0.05" -an -f null - 2>&1 \
    | sed -n 's/.*black_start:0[.0-9]* black_end:\([0-9.]*\).*/\1/p' | head -1)
  if [ -z "$LEAD" ]; then
    LEAD=$(python3 -c "import json;print(json.load(open('$IN/timeline.json'))['lead_seconds'])")
    echo "  écran noir introuvable, décalage pris dans timeline.json : $LEAD s"
  else
    echo "  début de la scène 01 à $LEAD s dans la capture"
  fi
  "$FFMPEG" -hide_banner -loglevel error -y -ss "$LEAD" -i "$IN/demo_raw.webm" -t "$TOTAL" \
    -vf "fps=30,scale=1920:1080:flags=lanczos,format=yuv420p" \
    -c:v libx264 -preset medium -crf 18 -r 30 -an -movflags +faststart "$MP4"
else
  echo "Aucune capture dans $IN : lancez d'abord node demo/record_demo.js" >&2
  exit 1
fi
echo "Vidéo : $MP4"

# ------------------------------------------------------------------ 2. sous-titres
python3 - "$DEMO/scenes.json" "$SRT" <<'PY'
import json, re, sys
spec = json.load(open(sys.argv[1], encoding='utf-8'))
WPS = spec.get('words_per_second', 2.4)
MAXL = 42  # caractères par ligne

def ts(t):
    ms = int(round(t * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"

def chunks(text):
    # découpe en phrases, puis en blocs de 2 lignes de MAXL caractères au plus
    parts = re.split(r'(?<=[.!?:;])\s+', text.strip())
    out = []
    for p in parts:
        words, cur = p.split(), ''
        for w in words:
            if len(cur) + 1 + len(w) > 2 * MAXL and cur:
                out.append(cur); cur = w
            else:
                cur = f"{cur} {w}".strip()
        if cur:
            out.append(cur)
    return out

def two_lines(s):
    if len(s) <= MAXL:
        return s
    words, best = s.split(), None
    for i in range(1, len(words)):
        a, b = ' '.join(words[:i]), ' '.join(words[i:])
        score = max(len(a), len(b))
        if best is None or score < best[0]:
            best = (score, a + '\n' + b)
    return best[1]

n, L = 0, []
for s in spec['scenes']:
    blocks = chunks(s['narration'])
    total_words = sum(len(b.split()) for b in blocks)
    speech = min(s['duration'] - 0.5, total_words / WPS)
    t = s['start'] + 0.3
    for b in blocks:
        d = speech * len(b.split()) / total_words
        n += 1
        L += [str(n), f"{ts(t)} --> {ts(min(t + d, s['start'] + s['duration'] - 0.1))}", two_lines(b), '']
        t += d
open(sys.argv[2], 'w', encoding='utf-8').write('\n'.join(L))
print(f"Sous-titres : {sys.argv[2]} ({n} blocs)")
PY

if [ "$BURN" = 1 ]; then
  BURNED="$OUTDIR/procura_sante_demo_soustitres.mp4"
  cp "$SRT" "$WORK/subs.srt"
  "$FFMPEG" -hide_banner -loglevel error -y -i "$MP4" \
    -vf "subtitles=$WORK/subs.srt:force_style='FontName=Inter,FontSize=11,PrimaryColour=&H00FFFFFF,BackColour=&H33170F0F,OutlineColour=&H33170F0F,BorderStyle=4,Outline=1,Shadow=0,MarginV=22'" \
    -c:v libx264 -preset medium -crf 18 -c:a copy -movflags +faststart "$BURNED"
  echo "Vidéo sous-titrée : $BURNED"
fi

# ------------------------------------------------------------------ 3. voix
mapfile -t VOICES < <(python3 - "$DEMO" <<'PY'
import json, os, sys
demo = sys.argv[1]
spec = json.load(open(os.path.join(demo, 'scenes.json'), encoding='utf-8'))
for s in spec['scenes']:
    f = os.path.join(demo, s['voice_file'])
    if os.path.isfile(f):
        print(f"{s['start']}\t{s['duration']}\t{f}")
PY
)
if [ "${#VOICES[@]}" -eq 0 ]; then
  echo "Pas de voix dans $DEMO/voix/ : seule la vidéo muette est produite."
  echo "Déposez voix/scene_01.mp3 ... scene_18.mp3 puis relancez ce script."
  exit 0
fi

echo "${#VOICES[@]} fichier(s) voix trouvé(s)"
INPUTS=(); FILTER=""; MIX=""
i=1
for line in "${VOICES[@]}"; do
  IFS=$'\t' read -r START DUR FILE <<<"$line"
  LEN=$("$FFPROBE" -v error -show_entries format=duration -of csv=p=0 "$FILE" 2>/dev/null || echo 0)
  if python3 -c "import sys;sys.exit(0 if float('$LEN' or 0) > float('$DUR') else 1)"; then
    echo "  ATTENTION $(basename "$FILE") dure ${LEN} s pour une scène de ${DUR} s : la fin sera coupée"
  fi
  INPUTS+=(-i "$FILE")
  DELAY=$(( START * 1000 + 300 ))
  FILTER+="[$i:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${DUR},adelay=${DELAY}|${DELAY}[v$i];"
  MIX+="[v$i]"
  i=$((i + 1))
done
N=$((i - 1))
FILTER+="${MIX}amix=inputs=${N}:duration=longest:normalize=0,apad,atrim=0:${TOTAL},loudnorm=I=-16:TP=-1.5:LRA=11[aout]"
VOIX="$OUTDIR/procura_sante_demo_voix.mp4"
"$FFMPEG" -hide_banner -loglevel error -y -i "$MP4" "${INPUTS[@]}" -filter_complex "$FILTER" \
  -map 0:v -map "[aout]" -c:v copy -c:a aac -b:a 192k -ar 48000 -t "$TOTAL" -movflags +faststart "$VOIX"
echo "Vidéo avec voix : $VOIX"
