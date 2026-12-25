"""Build index.html, a self-contained Three.js point cloud, from photo.png + depth_16bit.png.

    npm install three esbuild      # in this folder
    pip install numpy pillow
    python build.py

Two layers of dots are written:
  main   one sharp dot per grid cell, plus a small margin outside the photo
  under  a coarser copy pushed onto the surface *behind* each edge. It is hidden from the
         front and fills in when the camera drifts or the wind lifts the main dots.
"""
import base64
import gzip
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from make_depth import WATER, box  # noqa: E402

NODE = Path(os.environ.get("NODE_DIR", HERE)) / "node_modules"
MAIN, MAIN_PAD = (936, 1664), 20
UNDER, UNDER_PAD = (360, 640), 12
FOV = 60                    # vertical, degrees
NEAR, FAR, SKY = 1.7, 5.5, 6.5
PIVOT = 3.0                 # orbit centre
EDGE = 0.05                 # log-distance jump that counts as an edge
BEHIND = 20                 # how far (photo px) the under layer reaches behind edges


def windows(a, r):
    p = np.pad(a, r, constant_values=np.nan)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            yield p[r + dy:r + dy + a.shape[0], r + dx:r + dx + a.shape[1]]


def snap(z, r):
    """Move blurred in-between depths onto the nearer of the two real surfaces."""
    lo, hi = z.copy(), z.copy()
    for w in windows(z, r):
        lo, hi = np.fmin(lo, w), np.fmax(hi, w)
    return np.where(hi - lo > EDGE, np.where(z - lo < hi - z, lo, hi), z)


def rehome_strays(z):
    """Dots with almost no neighbours at their own distance join the local surface."""
    near = sum((np.abs(w - z) < .03).astype(int) for w in windows(z, 2)) - 1
    y, x = np.nonzero(near < 5)
    p = np.pad(z, 2, mode="edge")
    around = np.stack([p[y + j, x + i] for j in range(5) for i in range(5)])
    z = z.copy()
    z[y, x] = np.sort(around, 0)[12]
    return z, len(y)


def farthest(z, r):
    im = Image.fromarray(np.round((z - z.min()) / np.ptp(z) * 255).astype(np.uint8))
    m = np.asarray(im.filter(ImageFilter.MaxFilter(2 * r + 1)), float)
    return m / 255 * np.ptp(z) + z.min()


def main():
    d = np.asarray(Image.open(HERE.parent / "depth_16bit.png"), float) / 65535
    rgb = np.asarray(Image.open(HERE.parent / "photo.png").convert("RGB"), float)
    h, w = d.shape
    rel = np.clip((d - .06) / .94, 0, 1) ** (1 / .75)      # undo display curve
    z = 1 / (rel * (1 / NEAR - 1 / FAR) + 1 / FAR)         # model gives inverse depth
    z = np.log(np.where(d < .05, SKY, z)).astype(np.float32)
    raw = z
    for r in (2, 2, 1):
        z = snap(z, r)
    moved = int((np.abs(z - raw) > .01).sum())
    z, strays = rehome_strays(z)

    # Water = stream outline minus the leaves and twigs standing in front of it
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).polygon(WATER, fill=255)
    back = farthest(z, 14)
    water = box((np.asarray(m) > 0) & (z > back - .12), 2)

    # Under layer: distance of the farthest nearby surface, colour averaged from it only
    # (sky counts as distant trees here, or it would spread over them as flat grey)
    zt = np.minimum(z, np.log(FAR))
    zb = farthest(zt, BEHIND)
    zb = np.maximum(box(zb, 6), z) + .02
    acc, tot = np.zeros_like(rgb), np.zeros((h, w))
    far = (zt > farthest(zt, BEHIND) - .12).astype(float)
    for r, k in ((1, 1.), (4, .03), (12, 1e-3), (30, 3e-5)):
        for c in range(3):
            acc[..., c] += k * box(box(rgb[..., c] * far, r), r)
        tot += k * box(box(far, r), r)
    under = acc / (tot[..., None] + 1e-9)

    zmax = float(max(z.max(), zb.max()))
    zmin = float(z.min())
    blob, layers, total = b"", [], 0
    for (W, H), pad, zz, cc, ww in ((MAIN, MAIN_PAD, z, rgb, water),
                                    (UNDER, UNDER_PAD, zb, under, water * 0)):
        im = Image.fromarray(np.clip(cc, 0, 255).round().astype(np.uint8))
        cc = np.asarray(im.resize((W, H), Image.LANCZOS))
        zz = np.asarray(Image.fromarray(zz.astype(np.float32)).resize((W, H), Image.NEAREST))
        ww = np.asarray(Image.fromarray(ww.astype(np.float32)).resize((W, H), Image.BILINEAR))
        cc = np.pad(cc, ((pad, pad), (pad, pad), (0, 0)), mode="reflect")
        zz = np.pad(zz, pad, mode="edge")
        ww = np.pad(ww, pad, mode="reflect")
        code = np.round((zz - zmin) / (zmax - zmin) * 65535).astype("<u2")
        rgba = np.dstack([cc, np.round(ww * 255).astype(np.uint8)])
        layers.append(dict(w=W, h=H, pad=pad, z=len(blob), c=len(blob) + code.nbytes))
        blob += code.tobytes() + rgba.tobytes()
        total += code.size
    print("snapped to a surface:", moved, "strays re-homed:", strays, "dots:", total)

    data = dict(FOV=FOV, PIVOT=PIVOT, LOGZ0=zmin, LOGZ1=zmax, layers=layers,
                blob=base64.b64encode(gzip.compress(blob, 9)).decode())
    js = subprocess.run([NODE / ".bin/esbuild", HERE / "main.js", "--bundle", "--minify",
                         "--format=esm"], check=True, capture_output=True, text=True,
                        env={**os.environ, "NODE_PATH": str(NODE)}).stdout
    page = (HERE / "template.html").read_text()
    page = page.replace("/*DATA*/", "window.CLOUD=" + json.dumps(data))
    page = page.replace("/*APP*/", js.replace("</script", "<\\/script"))
    (HERE / "index.html").write_text(page)


main()
