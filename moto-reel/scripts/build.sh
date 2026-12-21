#!/usr/bin/env bash
# Rebuild moto-reel/out/moto-reel-16x9.mp4 from the raw iPhone clips.
# usage: scripts/build.sh <folder with IMG_1900.mov IMG_1903.mp4 IMG_1906.mp4 reference.mp4>
set -euo pipefail
IN=${1:?folder with source clips}
cd "$(dirname "$0")/.."
FONT=${FONT:-/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-SemiBold.ttf}
TMP=$(mktemp -d)
# 1) leg clip: source 42.9s-57.1s, rows 560-1280 of the rotated 720x1280 frame
ffmpeg -v error -y -ss 42.9 -t 14.2 -i "$IN/IMG_1906.mp4" -vf "crop=720:720:0:560" \
  -f rawvideo -pix_fmt bgr24 "$TMP/leg.raw"
# 2) extend the jeans over the exposed ankle
python3 scripts/ankle_fix.py "$TMP/leg.raw" "$TMP/leg_fixed.raw" 720 720
# 3) assemble: same cut points, strobe blacks, captions and audio as the reference
sed "s#\${FONT}#$FONT#g" scripts/graph.template.txt > "$TMP/graph.txt"
ffmpeg -v error -y -i "$IN/IMG_1900.mov" \
  -f rawvideo -pix_fmt bgr24 -s 720x720 -framerate 24000/1001 -i "$TMP/leg_fixed.raw" \
  -ss 33 -i "$IN/IMG_1903.mp4" -i "$IN/reference.mp4" \
  -filter_complex_script "$TMP/graph.txt" -map "[v]" -map 3:a \
  -c:v libx264 -preset slow -crf 17 -profile:v high -r 30 -c:a aac -b:a 192k -t 19.25 \
  -movflags +faststart out/moto-reel-16x9.mp4
rm -rf "$TMP"
