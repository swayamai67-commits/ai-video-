// Bundles everything into one self-contained HTML file that opens without a server.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
const r = await build({ entryPoints: [root + 'src/main.js'], bundle: true, minify: true, format: 'iife', write: false });
const js = r.outputFiles[0].text.replaceAll('</script', '<\\/script');
writeFileSync(root + 'marine-drive.html', readFileSync(root + 'src/index.html', 'utf8').replace('/*BUNDLE*/', () => js));
console.log('marine-drive.html', (js.length / 1024).toFixed(0) + ' KB');
