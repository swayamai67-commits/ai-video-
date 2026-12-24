# Marine Drive, Mumbai: Three.js blockout (9:16)

Open `marine-drive.html` in any browser. It is one file and needs no server.
**Overlay a photo** lays any 9:16 photo over the render, with an opacity slider.

**The camera, road, coastline and buildings are locked.** They live in `src/layout.js` and
`src/path.js`; change them only when the client asks. `npm run verify` fails if they change.

| Command | Does |
| --- | --- |
| `npm install && npm run build` | rebuild `marine-drive.html` |
| `npm run render` | save a 2160 x 3840 still to `out/render-4k.png` |
| `npm run overlay -- photo.jpg` | save `out/render.png` and a 50 % overlay on the photo |
| `npm run verify` | check wall, road, towers, traffic and the layout lock |

Building edges, apart from the tallest tower, were traced from `reference/style-reference.jpg`,
because the original photo was not available. Re-check them against the photo.
