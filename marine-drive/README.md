# Marine Drive, Mumbai: 16-second day-night loop (Three.js, 9:16)

- `out/marine-drive-loop.mp4`: 1080 x 1920, 30 fps, 480 frames. Sunset, night, sunrise, day, back to sunset.
- `marine-drive.html`: the live scene in one file, no server needed. It needs a computer with a good graphics card.
  **Overlay a photo** lays any 9:16 photo over the picture, with an opacity slider.

**The camera, road, coastline and buildings are locked.** They live in `src/layout.js` and
`src/path.js`; change them only when the client asks. `npm run verify` fails if they change.

Every moving thing is a function of loop time only (`src/cycle.js`), and every random value is seeded.

| Command | Does |
| --- | --- |
| `npm install && npm run build` | rebuild `marine-drive.html` |
| `npm run render` | stills of sunset, night, sunrise and day (add `1 name=seconds` for others) |
| `npm run export` | render all 480 frames and encode the MP4 |
| `npm run verify` | check layout, traffic, crowd and movement over the whole loop |
| `python3 scripts/loopcheck.py /tmp` | play the MP4 three times over and measure the joins |
| `npm run overlay -- photo.jpg` | 50 % overlay of the day still on a photo |

Building edges, apart from the tallest tower, were traced from `reference/style-reference.jpg`,
because the original photo was not available. Re-check them against the photo.
