"""Extend the jeans down over the exposed ankle.

Reads raw BGR frames (W x H) from stdin-file, writes processed raw frames.
Two passes: detect per-frame ankle geometry, smooth it over time, then warp.
usage: ankle.py in.raw out.raw W H [debug_dir]
"""
import sys, os, numpy as np, cv2

inp, outp, W, H = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
dbg = sys.argv[5] if len(sys.argv) > 5 else None
FS = W * H * 3
n = os.path.getsize(inp) // FS
frames = np.memmap(inp, dtype=np.uint8, mode='r', shape=(n, H, W, 3))

K = 120          # px of denim above the hem used as the stretch source
MARGIN = 6       # push hem this far onto the sock


def skin_mask(im):
    ycc = cv2.cvtColor(im, cv2.COLOR_BGR2YCrCb)
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    Cr, Cb = ycc[..., 1], ycc[..., 2]
    m = ((Cr >= 136) & (Cr <= 185) & (Cb >= 75) & (Cb <= 127) & (hsv[..., 1] > 35) & (hsv[..., 2] > 45))
    return m.astype(np.uint8) * 255


def detect(im):
    m = skin_mask(im)
    mc = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (9, 35)))
    mc = cv2.morphologyEx(mc, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    num, lab, st, cen = cv2.connectedComponentsWithStats(mc)
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    best = None
    for i in range(1, num):
        x, y, w, h, a = st[i]
        if a < 600 or w < 35 or w > 260 or y < K + 10 or x <= 2 or x + w >= W - 2:
            continue
        # denim must sit right above the blob
        band = hsv[max(0, y - 22):y - 4, x + w // 4:x + 3 * w // 4]
        if band.size == 0 or np.median(band[..., 2]) > 125:
            continue
        if best is None or y < best[1]:
            best = (i, y)
    if best is None:
        return None
    i = best[0]
    x, y, w, h, a = st[i]
    comp = (lab == i)
    cols = np.where(comp.any(0))[0]
    T = []
    B = np.full(W, -1.0)
    for c in cols:
        ys = np.where(comp[:, c])[0]
        T.append(ys.min()); B[c] = ys.max()
    T = float(np.percentile(T, 30))  # hem line (skin top)
    # jeans span just above the hem: dark pixels connected around blob centre
    row = hsv[int(T) - 14, :, 2].astype(int)
    cx = int(x + w / 2)
    dark = row < 120
    l = cx
    while l > 0 and (dark[l - 1] or dark[max(0, l - 4)]):
        l -= 1
    r = cx
    while r < W - 1 and (dark[r + 1] or dark[min(W - 1, r + 4)]):
        r += 1
    # stay on the ankle: jeans hem is only a little wider than the skin blob
    PAD = 10
    l = max(0, x - PAD); r = min(W - 1, x + w - 1 + PAD)
    # trim padding that is not denim (road/light gaps) right above the hem
    vrow = hsv[max(0, int(T) - 10), :, 2]
    while r > x + w - 1 and vrow[r] > 115:
        r -= 1
    while l < x and vrow[l] > 115:
        l += 1
    # also drop edge columns whose stretch source (above the hem) has bright bits
    def bright(c):
        col = hsv[max(0, int(T) - K):int(T), c, 2]
        return (col > 125).mean() > 0.06
    while r > x + w // 2 and bright(r):
        r -= 1
    while l < x + w // 2 and bright(l):
        l += 1
    if r - l < 25:
        return None
    bb = B[l:r + 1].copy()
    good = bb >= 0
    if good.sum() < 5:
        return None
    idx = np.arange(len(bb))
    bb = np.interp(idx, idx[good], bb[good])
    # ramp the target bottom back up to the hem across the padding so the
    # extended leg has rounded sides rather than a hard rectangular block
    gi = np.where(good)[0]
    for j in range(len(bb)):
        d = gi[0] - j if j < gi[0] else (j - gi[-1] if j > gi[-1] else 0)
        if d > 0:
            f = max(0.0, 1 - d / PAD)
            bb[j] = T + (bb[j] - T) * f
    return dict(T=T, l=float(l), r=float(r), bot=bb, cx=cx)


params = [detect(np.array(frames[k])) for k in range(n)]
miss = [k for k in range(n) if params[k] is None]
print('missed', miss)
det = [k for k in range(n) if params[k] is not None]
for k in miss:
    j = min(det, key=lambda d: abs(d - k))
    if abs(j - k) <= 6:
        params[k] = params[j]

# temporal smoothing of scalars (centered median of 3), only between detected frames
def sm(key):
    vals = [p[key] if p else None for p in params]
    out = []
    for k in range(n):
        w = [v for v in vals[max(0, k - 1):k + 2] if v is not None]
        out.append(float(np.median(w)) if w else None)
    return out

Ts, Ls, Rs = sm('T'), sm('l'), sm('r')

fo = open(outp, 'wb')
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
for k in range(n):
    im = np.array(frames[k])
    p = params[k]
    if p is None:
        fo.write(im.tobytes()); continue
    T, l, r = Ts[k], int(Ls[k]), int(Rs[k])
    # bottom target per column over [l, r]; extend raw bot (aligned with raw l)
    bot_raw = p['bot']; l0 = int(p['l'])
    xs = np.arange(l, r + 1)
    bot = np.interp(xs, np.arange(l0, l0 + len(bot_raw)), bot_raw)
    bot = cv2.GaussianBlur(bot.reshape(1, -1).astype(np.float32), (0, 0), sigmaX=10).ravel() if len(bot) > 3 else bot
    bot = np.maximum(bot + MARGIN, T + 4)
    mapy = yy.copy()
    ya = T - K
    # horizontal taper weight at the jeans edges
    span = r - l + 1
    wgt = np.ones(span, np.float32)
    tap = min(3, span // 4)
    if tap > 0:
        ramp = (np.arange(tap) + 1) / (tap + 1)
        wgt[:tap] = ramp; wgt[-tap:] = ramp[::-1]
    for j, c in enumerate(xs):
        if c < 0 or c >= W:
            continue
        ye = T + (bot[j] - T) * wgt[j]
        y0, y1 = int(max(0, ya)), int(min(H - 1, np.ceil(ye)))
        ys = np.arange(y0, y1 + 1, dtype=np.float32)
        mapy[y0:y1 + 1, c] = ya + (ys - ya) * (K / (ye - ya))
    out = cv2.remap(im, xx, mapy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    # residual skin slivers around the ankle box -> inpaint with surroundings
    x0, x1 = max(0, l - 30), min(W, r + 30)
    y0, y1 = int(max(0, T - 10)), int(min(H, bot.max() + 25))
    res = np.zeros((H, W), np.uint8)
    res[y0:y1, x0:x1] = skin_mask(out)[y0:y1, x0:x1]
    res = cv2.dilate(res, np.ones((5, 5), np.uint8))
    if res.any():
        out = cv2.inpaint(out, res, 5, cv2.INPAINT_TELEA)
    if dbg and k % 12 == 0:
        cv2.imwrite(f'{dbg}/dbg_{k:04d}.jpg', np.hstack([im, out]))
    fo.write(out.tobytes())
fo.close()
print('frames', n, 'detected', sum(p is not None for p in params))
