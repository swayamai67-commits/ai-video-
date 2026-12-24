// Renders frames first..last-1 step n as PNG. usage: node scripts/export.mjs dir offset n
// Frames already on disk are kept, so an interrupted export carries on where it stopped.
import { writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import { open } from './open.mjs';
const [dir, k, n] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4])];
mkdirSync(dir, { recursive: true });
const { browser, page, errors } = await open(1);
for (let f = k; f < 480; f += n) {
  const out = `${dir}/${String(f).padStart(4, '0')}.png`; if (existsSync(out)) continue;
  const b = await page.evaluate((t) => { window.renderAt(t); return document.getElementById('c').toDataURL('image/png').split(',')[1]; }, f / 30);
  writeFileSync(out + '.part', Buffer.from(b, 'base64')); renameSync(out + '.part', out);
}
if (errors.length) { console.error(errors.slice(0, 3)); process.exitCode = 1; }
await browser.close();
