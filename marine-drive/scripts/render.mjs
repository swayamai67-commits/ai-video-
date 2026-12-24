// Renders at 2160 x 3840 and saves out/render-4k.png; overlay.py makes the 1080 x 1920 version.
import { open } from './open.mjs';
const dpr = Number(process.argv[2] || 2);
const { browser, page, errors } = await open(dpr);
await page.addStyleTag({ content: '#bar{display:none!important}' });
await page.screenshot({ path: new URL('../out/render-4k.png', import.meta.url).pathname, timeout: 300000 });
console.log('triangles', await page.evaluate('__scene.triangles'), errors);
await browser.close();
