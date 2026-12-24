// Quick look: small frames at even times. usage: node scripts/sheet.mjs outdir k n total
import { writeFileSync, mkdirSync } from 'node:fs';
import { open } from './open.mjs';
const [dir, k, n, total] = [process.argv[2], ...process.argv.slice(3).map(Number)];
mkdirSync(dir, { recursive: true });
const { browser, page, errors } = await open(1);
const T0 = Date.now(); let c = 0;
for (let i = k; i < total; i += n) {
  const b = await page.evaluate(([t]) => { window.renderAt(t, 540, 960); return document.getElementById('c').toDataURL('image/png').split(',')[1]; }, [(i / total) * 16]);
  writeFileSync(`${dir}/${String(i).padStart(3, '0')}.png`, Buffer.from(b, 'base64')); c++;
}
console.log(((Date.now() - T0) / c).toFixed(0), 'ms/frame', errors.slice(0, 2));
await browser.close();
