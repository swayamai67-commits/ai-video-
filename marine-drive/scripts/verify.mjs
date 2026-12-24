// Checks the built scene against the brief. Exits 1 on any failure.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { open } from './open.mjs';
import * as L from '../src/layout.js';
import { project, pointAt, off, unproject, S_MAX, PITCH } from '../src/path.js';

const LOCK = '412bf4d546ce3c79';
let bad = 0;
const ok = (name, pass, info) => { if (!pass) bad++; console.log(pass ? 'PASS' : 'FAIL', name, '-', info); };
const sha = createHash('sha256').update(readFileSync(new URL('../src/layout.js', import.meta.url))).update(readFileSync(new URL('../src/path.js', import.meta.url))).digest('hex').slice(0, 16);
ok('layout locked', sha === LOCK, sha);

const curve = (d, y = 0) => { const o = []; for (let s = -30; s <= S_MAX; s += 0.4) { const p = pointAt(s, d(s)); o.push(project(p.x, y, p.z)); } return o; };
const dist = (pts, line) => pts.map(([x, y]) => Math.min(...line.map(([a, b]) => Math.hypot(a - x, b - y))));
const wall = curve(() => 0, 1), e = dist(L.WALL_BRIEF.map(([x, y]) => [x * 10.8, y * 19.2]), wall);
ok('sea wall through the 10 brief points', Math.max(...e) < 3, 'worst ' + Math.max(...e).toFixed(1) + ' px of 1080 x 1920');
const hz = project(0, 60, -1e7)[1] / 1920;
ok('horizon 38 %', Math.abs(hz - 0.38) < 1e-3, (hz * 100).toFixed(2) + ' %, pitch ' + (PITCH * 57.2958).toFixed(2) + ' deg');
// road edges traced from the style reference
const road = {
  kerbL: [[345, 1920], [480, 1742], [620, 1535], [700, 1400], [760, 1240], [728, 1025], [655, 950], [622, 922]],
  median: [[612, 1920], [700, 1720], [760, 1580], [845, 1350], [866, 1240], [855, 1110], [775, 1000], [668, 920], [636, 880]],
  kerbR: [[875, 1920], [935, 1670], [978, 1400], [983, 1300], [960, 1150], [880, 1045], [760, 955], [680, 900], [663, 875]],
};
for (const [k, pts] of Object.entries(road)) { const d = dist(pts, curve((s) => off(k, s))); ok('road ' + k + ' vs style reference', Math.max(...d) < 12, 'mean ' + (d.reduce((a, b) => a + b) / d.length).toFixed(1) + ' px, worst ' + Math.max(...d).toFixed(1) + ' px'); }

const { browser, page, errors } = await open(1);
const S = await page.evaluate('({ ...window.__scene, wall: 0 })');
await browser.close();
ok('no page errors', !errors.length, errors.join('; ') || 'none');
const be = S.buildings.map((b) => Math.max(Math.abs(b.dl), Math.abs(b.dr), Math.abs(b.dt)));
ok(`building edges and tops (${be.length})`, Math.max(...be) < 1, 'worst ' + Math.max(...be).toFixed(2) + ' px');
ok('buildings clear of road and footpath', Math.min(...S.buildings.map((b) => b.clear)) > 51, 'closest ' + Math.min(...S.buildings.map((b) => b.clear)).toFixed(1) + ' m from wall');
const gaps = S.traffic.filter((v) => v.gap !== null).map((v) => v.gap);
ok('gaps 20-40 m', Math.min(...gaps) >= 20 && Math.max(...gaps) <= 40, `${gaps.length} gaps, ${Math.min(...gaps).toFixed(1)}-${Math.max(...gaps).toFixed(1)} m`);
const near = S.traffic.filter((v) => v.z > -900);
ok('drive on the left', near.every((v) => (v.side === 'L' ? v.hz < 0 : v.hz > 0)), 'sea-side carriageway heads away, city side comes toward camera');
const n = {}; S.traffic.forEach((v) => { n[v.type] = (n[v.type] || 0) + 1; });
ok('vehicle types', Object.keys(n).sort().join() === 'bike,bus,car,taxi', JSON.stringify(n));
ok('crowd in groups of 1-3', S.crowd.groups.every((g) => g >= 1 && g <= 3), `${S.crowd.count} people in ${S.crowd.groups.length} groups`);
for (const [k, a] of Object.entries(S.instancing)) ok(k + ' instanced, no identical copies', !a.notInstanced && !a.identical, `${a.checked} instances checked in ${a.drawCalls} draw calls`);
console.log('tetrapods', S.tetrapods, 'palms', S.palms, 'streetlights', S.lights);
process.exit(bad ? 1 : 0);
