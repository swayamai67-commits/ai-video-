// node export.js <outDir> [first] [last] [step]   Renders loop frames (30 fps, 360 total) as PNG.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
(async () => {
  const [out, a = 0, b = 359, step = 1] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 90, height: 160 } });
  page.on("pageerror", (e) => { console.error(e.message); process.exit(1); });
  page.on("console", (m) => m.type() === "error" && console.error(m.text()));
  await page.goto("file://" + path.join(__dirname, "index.html"));
  await page.waitForFunction(() => window.cloud, null, { timeout: 180000 });
  const save = (name, url) => fs.writeFileSync(path.join(out, name), Buffer.from(url.split(",")[1], "base64"));
  for (let f = +a; f <= +b; f += +step)
    save(`f${String(f).padStart(4, "0")}.png`, await page.evaluate((t) => cloud.frame(t), f / 30));
  if (process.env.SIDE) save("side.png", await page.evaluate(() => cloud.frame(0, [14, 3])));
  if (process.env.GAPS) for (let f = 0; f < 360; f += 15)
    console.log("frame", f, "uncovered pixels", await page.evaluate((t) => cloud.gaps(t), f / 30));
  await browser.close();
})();
