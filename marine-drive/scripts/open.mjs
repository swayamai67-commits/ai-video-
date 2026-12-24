import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
export async function open(dpr) {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: dpr });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' || /THREE/.test(m.text())) errors.push(m.text()); });
  await page.goto('file://' + new URL('../marine-drive.html', import.meta.url).pathname + '?still');
  await page.waitForFunction('window.__ready', null, { timeout: 400000 }).catch((e) => { throw new Error(errors.join('\n') || e); });
  return { browser, page, errors };
}
