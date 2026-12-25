"""Crop + shadow lift + Depth Anything V2 (Small, Apache-2.0) depth map.

Runs locally on CPU, no account needed:
    pip install numpy pillow onnxruntime
    python make_depth.py            # downloads the 99 MB model on first run

Set DEPTH_MODEL to use an existing copy of the .onnx file.
Crop box, stream outline and sky area below are specific to source.jpg.
"""
import os
import urllib.request
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
URL = ("https://github.com/fabio-sim/Depth-Anything-ONNX/releases/download/"
       "v2.0.0/depth_anything_v2_vits_dynamic.onnx")
MODEL = Path(os.environ.get("DEPTH_MODEL", HERE / "depth_anything_v2_vits.onnx"))

CROP = (129, 13, 957, 1485)  # 828x1472 = exact 9:16, 11.8%-87.2% of the width
# Stream outline, in cropped pixels
WATER = [(0, 1005), (100, 995), (200, 978), (300, 953), (350, 935), (460, 915),
         (520, 890), (560, 868), (640, 838), (700, 830), (828, 850), (828, 1000),
         (740, 1012), (600, 1042), (560, 1068), (470, 1104), (400, 1138),
         (310, 1155), (230, 1182), (190, 1192), (150, 1175), (100, 1135),
         (40, 1088), (0, 1088)]
SKY_BOTTOM = 720        # no sky below this row
NOT_SKY = (690, 620)    # right of / below this: glossy leaves, not sky
FAR_FLOOR = 0.06        # darkest value for anything that is not sky


def smooth(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def box(a, r):
    for ax in (0, 1):
        n = a.shape[ax]
        c = np.cumsum(a, axis=ax, dtype=np.float64)
        c = np.concatenate([np.zeros_like(np.take(c, [0], ax)), c], ax)
        hi, lo = np.minimum(np.arange(n) + r + 1, n), np.maximum(np.arange(n) - r, 0)
        shape = [1, 1]
        shape[ax] = n
        a = (np.take(c, hi, ax) - np.take(c, lo, ax)) / (hi - lo).reshape(shape)
    return a


def guided(guide, src, r, eps):
    mg, ms = box(guide, r), box(src, r)
    a = (box(guide * src, r) - mg * ms) / (box(guide * guide, r) - mg * mg + eps)
    return box(a, r) * guide + box(ms - a * mg, r)


def lift_shadows(rgb):
    y = rgb @ np.array([.2126, .7152, .0722])
    base = guided(y, y, 24, 0.01)
    w = (1 - smooth(.10, .50, base)) * (1 - smooth(.35, .65, y))
    m = Image.new("L", rgb.shape[1::-1], 0)
    ImageDraw.Draw(m).polygon(WATER, fill=255)
    water = np.asarray(m) > 0
    near = np.asarray(m.filter(ImageFilter.GaussianBlur(14)), float) / 255
    w *= np.clip(1 - 2 * near, 0, 1) * ~water   # exactly 0 on the stream
    return np.clip(rgb * (1 + .50 * w[..., None]), 0, 1), water


def run_model(sess, img, size):
    x = np.asarray(img.resize(size, Image.BICUBIC), np.float32) / 255
    x = (x - [.485, .456, .406]) / [.229, .224, .225]
    d = sess.run(None, {"image": x.transpose(2, 0, 1)[None].astype(np.float32)})[0]
    d = Image.fromarray(d.squeeze().astype(np.float32)).resize(img.size, Image.BICUBIC)
    d = np.asarray(d, float)
    return (d - d.min()) / np.ptp(d)


def sky_mask(rgb):
    lo, hi = rgb.min(2), rgb.max(2)
    m = smooth(.62, .78, lo) * (1 - smooth(.16, .28, (hi - lo) / (hi + 1e-6)))
    m[SKY_BOTTOM:] = 0
    m[NOT_SKY[1]:, NOT_SKY[0]:] = 0
    return m * smooth(8, 16, box(m, 3) * 49)   # drop glints and tiny specks


def main():
    if not MODEL.exists():
        print("Downloading model ...")
        part = MODEL.with_suffix(".part")
        urllib.request.urlretrieve(URL, part)
        part.replace(MODEL)
    img = Image.open(HERE / "source.jpg").convert("RGB").crop(CROP)
    rgb = np.asarray(img, float) / 255
    lifted, water = lift_shadows(rgb)
    photo = Image.fromarray((lifted * 255).round().astype(np.uint8))
    photo.save(HERE / "photo.png")

    sess = ort.InferenceSession(str(MODEL), providers=["CPUExecutionProvider"])
    coarse = run_model(sess, img, (518, 924))     # reliable layer order
    fine = run_model(sess, img, (1036, 1848))     # fine leaf and twig edges
    d = np.clip(guided(fine, coarse, 5, 2e-6), 0, 1)
    d = (d - d.min()) / np.ptp(d)
    d = FAR_FLOOR + (1 - FAR_FLOOR) * d ** .75    # open up distant layers
    sky = sky_mask(rgb)
    sky[:, 600:] *= d[:, 600:] < .38              # shiny spots on vine and trunk
    d *= 1 - sky
    Image.fromarray((d * 65535).round().astype(np.uint16)).save(HERE / "depth_16bit.png")
    depth = Image.fromarray((d * 255).round().astype(np.uint8))
    depth.save(HERE / "depth.png")

    w, h = photo.size
    side = Image.new("RGB", (2 * w + 16, h), "white")
    side.paste(photo, (0, 0))
    side.paste(depth.convert("RGB"), (w + 16, 0))
    side.save(HERE / "side_by_side.png")
    return img, photo, d, sky, water


if __name__ == "__main__":
    main()
