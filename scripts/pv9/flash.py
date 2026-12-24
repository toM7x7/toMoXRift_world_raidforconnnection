"""光の点滅の点検。1 秒のうちに、画面の 4 分の 1 より広い所が 3 回より多く光っていないか（WCAG 2.3.1 の考え方）。
  python scripts/pv9/flash.py cut-draft      … output/pv9/cut-draft/NNNNN.jpg を読む
"""
import glob, os, sys
import numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
D = os.path.join(os.path.dirname(__file__), '../../output/pv9', sys.argv[1] if len(sys.argv) > 1 else 'cut-draft')
files = sorted(glob.glob(os.path.join(D, '*.jpg')))
def lum(f):
    im = Image.open(f); im.draft('RGB', (240, 135)); a = np.asarray(im.convert('RGB').resize((64, 36), Image.BOX), np.float32) / 255
    a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); return a @ np.array([.2126, .7152, .0722], np.float32)
with ThreadPoolExecutor(4) as ex: L = np.stack(list(ex.map(lum, files)))
n = len(L)
# 画面の 4 分の 1 の窓を 9 か所に置き、窓の平均の明るさが 1 割以上 上がって下がる（または逆）のを 1 回と数える
box = [(y, x) for y in (0, 9, 18) for x in (0, 16, 32)]; M = np.stack([L[:, y:y + 18, x:x + 32].mean((1, 2)) for y, x in box], 1)
turn = np.zeros(M.shape, np.int8); lo, hi, state = M[0].copy(), M[0].copy(), np.zeros(len(box), np.int8)
for i in range(1, n):
    x = M[i]; lo = np.minimum(lo, x); hi = np.maximum(hi, x)
    up = (x - lo >= .1) & (lo < .8) & (state <= 0); dn = (hi - x >= .1) & (x < .8) & (state >= 0)
    turn[i][up] = 1; turn[i][dn] = -1; state = np.where(up, 1, np.where(dn, -1, state)); hi = np.where(up | (state > 0), np.maximum(x, np.where(up, x, hi)), hi); hi = np.where(dn, x, hi); lo = np.where(dn, x, lo); lo = np.where(up, x, lo)
c = np.cumsum(turn != 0, 0); k = np.array([((c[i + 30] - c[i]) / 2).max() for i in range(n - 30)]); bad, near = np.flatnonzero(k > 3), np.flatnonzero(k > 2)
def runs(ix):
    out = []
    for i in ix:
        if out and i - out[-1][1] <= 2: out[-1][1] = int(i)
        else: out.append([int(i), int(i)])
    return out
print(len(files), 'コマ', '｜ 1 秒に 3 回を超えて広く光る所：', runs(bad) or 'なし', '｜ 2 回を超える所：', runs(near) or 'なし', '｜ いちばん多い所', float(k.max()), '回／秒')
if len(sys.argv) > 2:   # 例：650-730 … その間の、いちばん揺れる窓の明るさ（百分率）
    a, b = map(int, sys.argv[2].split('-')); w = int((c[b] - c[a]).argmax()); print('窓', box[w], ' '.join(f'{f}:{M[f, w] * 100:.0f}{"↑" if turn[f, w] > 0 else "↓" if turn[f, w] < 0 else ""}' for f in range(a, b)))
