// Renders the frames around the join and compares them, at full size.
import { writeFileSync } from 'node:fs';
import { open } from './open.mjs';
const dir = process.argv[2], list = process.argv.slice(3);
const { browser, page } = await open(1);
for (const f of list) {
  const b = await page.evaluate(([t]) => { window.renderAt(t); return document.getElementById('c').toDataURL('image/png').split(',')[1]; }, [(Number(f) / 480) * 16]);
  writeFileSync(`${dir}/f${f}.png`, Buffer.from(b, 'base64'));
}
await browser.close();
