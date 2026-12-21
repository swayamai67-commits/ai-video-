# Moto reel: recut of a 19 s reference with own iPhone footage

`out/moto-reel-16x9.mp4`: 1920×1080 · 30 fps · 19.25 s, with the reference reel's audio.

## Edit map (frames at 30 fps, same cut points as the reference)

| Frames | Time | Shot | Source |
|---|---|---|---|
| 0–131 | 0.00–4.40 | Opener with strobe blacks at 87–90, 97–102, 109–114, 121–126 | IMG_1900 (full clip, slowed to 93 %) |
| 132–287 | 4.40–9.60 | Leg/boot, continuous | IMG_1906 43.0 s → |
| 288–300 / 301–311 / 312–324 | 9.60–10.83 | Leg/boot jump cuts | IMG_1906 50.0 s / 53.0 s / 56.0 s |
| 325–577 | 10.83–19.25 | Rear wheel; strobe blacks at 532–535, 542–547, 554–559, 566 → end | IMG_1903 33.0 s → |

Captions (JetBrains Mono SemiBold, white):
- 0–131: “aggressive riding doesn't k\*ll you, / being bad at it does”
- 450, 452, 454–479: “[ hard brake ] / downshift + revmatch” (flicker-in like the reference)
- 481–517: “[ hard brake ] / progressive brake”

## Ankle fix

`scripts/ankle_fix.py` finds the exposed ankle in every frame (skin-colour blob directly under the denim) and stretches the jeans above it down to the boot collar, so the pants appear to reach the boot. Frames where it misses borrow the geometry of the nearest detected frame. All 342 processed frames were checked: no ankle skin is left.

## Rebuild

`scripts/build.sh <folder with IMG_1900.mov, IMG_1903.mp4, IMG_1906.mp4, reference.mp4>` (needs ffmpeg, Python 3, opencv-python-headless, numpy). The raw clips are not committed.
