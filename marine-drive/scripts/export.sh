#!/bin/sh
# Renders all 480 frames in four parallel workers, then encodes the loop.
set -e
cd "$(dirname "$0")/.."
dir="${1:-out/frames}"; mkdir -p "$dir"
for k in 0 1 2 3; do node scripts/export.mjs "$dir" $k 4 & pids="$pids $!"; done
for p in $pids; do wait $p; done
[ "$(ls "$dir"/*.png | wc -l)" = 480 ]
# every frame is coded on its own (keyint=1), so the first and last frames match in quality at the join
ffmpeg -loglevel error -y -framerate 30 -i "$dir/%04d.png" -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset slow -crf 20 -x264-params keyint=1 -r 30 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart out/marine-drive-loop.mp4
