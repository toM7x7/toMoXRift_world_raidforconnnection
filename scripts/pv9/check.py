"""書き出した動画の点検。全コマを復号して、抜け・大きさ・音量・点滅を数え、画面を抜き出す。
  python scripts/pv9/check.py docs/pv/XRift-Raid-alpha-0.01.mp4
"""
import hashlib, os, sys
import av, numpy as np
from PIL import Image
from scipy.signal import lfilter, resample_poly
sys.stdout.reconfigure(encoding='utf-8')
P = sys.argv[1]; out = os.path.join(os.path.dirname(__file__), '../../output/pv9/mp4'); os.makedirs(out, exist_ok=True)
size = os.path.getsize(P); print('大きさ', f'{size:,} バイト（{size / 1e6:.2f} MB）', '50MB 未満' if size < 50_000_000 else '※ 50MB を超えている')
with av.open(P) as c:
    v, a = c.streams.video[0], c.streams.audio[0]; print('映像', v.codec_context.name, v.codec_context.profile, f'{v.width}x{v.height}', v.average_rate, v.codec_context.pix_fmt, '｜音', a.codec_context.name, a.rate, a.channels, 'ch', '｜', dict(c.metadata))
    pts, L, small = [], [], []
    for f in c.decode(v):
        pts.append(float(f.pts * v.time_base)); g = f.reformat(width=128, height=72, format='rgb24').to_ndarray().astype(np.float32) / 255
        g = np.where(g <= .04045, g / 12.92, ((g + .055) / 1.055) ** 2.4) @ np.array([.2126, .7152, .0722], np.float32); L.append(g.reshape(36, 2, 64, 2).mean((1, 3)))
        if len(pts) % 60 == 31: f.to_image().resize((640, 360), Image.LANCZOS).save(os.path.join(out, f'{len(pts) - 1:05d}.jpg'), quality=88)
d = np.diff(pts); print('コマ', len(pts), f'{pts[-1] + 1 / 30:.3f} 秒', 'コマの間', f'{d.min() * 1000:.2f}〜{d.max() * 1000:.2f} ms', 'ほとんど動かない黒いコマ', int(sum(x.max() < .01 for x in L)))
with av.open(P) as c:
    r = av.AudioResampler(format='fltp', layout='stereo', rate=48000); X = [g.to_ndarray() for f in c.decode(audio=0) for g in r.resample(f)]
x = np.concatenate(X, 1).T.astype(np.float64); print('音の長さ', f'{len(x) / 48000:.3f} 秒')
y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x, axis=0); y = lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], y, axis=0)
n, h = 19200, 4800; p = np.array([(y[i:i + n] ** 2).mean(0).sum() for i in range(0, len(y) - n, h)]); lu = lambda q: -0.691 + 10 * np.log10(q + 1e-12); q = p[lu(p) > -70]; q = q[lu(q) > lu(q.mean()) - 10]
print('音量', f'{lu(q.mean()):.2f} LUFS', '真のピーク', f'{20 * np.log10(np.abs(resample_poly(x, 4, 1, axis=0)).max()):.2f} dBTP')
# 点滅：flash.py と同じ数え方（画面の 4 分の 1 の窓 9 か所）
L = np.stack(L); box = [(yy, xx) for yy in (0, 9, 18) for xx in (0, 16, 32)]; M = np.stack([L[:, yy:yy + 18, xx:xx + 32].mean((1, 2)) for yy, xx in box], 1); turn = np.zeros(M.shape, bool)
for w in range(len(box)):
    lo = hi = M[0, w]; st = 0
    for i in range(1, len(M)):
        z = M[i, w]; lo, hi = min(lo, z), max(hi, z)
        if z - lo >= .1 and lo < .8 and st <= 0: turn[i, w] = True; st = 1; hi = z; lo = z
        elif hi - z >= .1 and z < .8 and st >= 0: turn[i, w] = True; st = -1; lo = z; hi = z
k = np.cumsum(turn, 0); print('1 秒の点滅', float(((k[30:] - k[:-30]) / 2).max()), '回まで（3 回以下ならよい）')
print('SHA-256', hashlib.sha256(open(P, 'rb').read()).hexdigest())
