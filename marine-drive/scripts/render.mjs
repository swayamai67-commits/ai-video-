// Stills. usage: node scripts/render.mjs [scale] name=seconds ...
import { writeFileSync } from 'node:fs';
import { open } from './open.mjs';
const [k = '2', ...list] = process.argv.slice(2), n = Number(k);
const shots = (list.length ? list : ['sunset=0', 'night=4.4', 'sunrise=8.1', 'day=11.6']).map((s) => s.split('='));
const { browser, page, errors } = await open(1);
for (const [name, t] of shots) {
  const t0 = Date.now();
  const b64 = await page.evaluate(async ([t, w, h]) => { window.renderAt(t, w, h); return document.getElementById('c').toDataURL('image/png').split(',')[1]; }, [Number(t), 1080 * n, 1920 * n]);
  writeFileSync(new URL(`../out/${name}.png`, import.meta.url), Buffer.from(b64, 'base64'));
  console.log(name, t + 's', Date.now() - t0, 'ms');
}
if (errors.length) console.log(errors.slice(0, 5).join('\n').slice(0, 3000));
await browser.close();
