"""PV の音をまぜる。時間割は edl.js（node で読む）。素材は Codex の Sound で作った物だけ（output/pv9/audio と output/audio-work/sfx）。
  python scripts/pv9/mix.py            → output/pv9/mix.wav（48kHz ステレオ、-14 LUFS・真のピーク -1.5dB 以下）と mix-voice.wav
音の大きさは「その切り出しでいちばん大きい 50ms」の dB で書く（素材ごとの大きさの違いを気にしなくてよい）。
"""
import json, os, subprocess, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, resample_poly, sosfiltfilt
from scipy.ndimage import minimum_filter1d, uniform_filter1d
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')); os.chdir(ROOT); SR = 48000
T = json.loads(subprocess.run(['node', '-e', "import('./scripts/pv9/edl.js').then(m=>console.log(JSON.stringify({AT:m.AT,LEN:m.LEN,TOTAL:m.TOTAL})))"], capture_output=True, text=True, check=True).stdout)
AT, LEN, DUR = T['AT'], T['LEN'], T['TOTAL'] / 30; N = int(DUR * SR) + SR
SRC = {}
def wav(n):
    if n not in SRC:
        p = next(q for q in (f'output/pv9/audio/{n}.wav', f'output/audio-work/sfx/{n}.wav') if os.path.exists(q)); x, sr = sf.read(p, always_2d=True, dtype='float64'); assert sr == SR, (n, sr); SRC[n] = np.repeat(x, 2, 1) if x.shape[1] == 1 else x[:, :2]
    return SRC[n]
db = lambda v: 10 ** (v / 20)
def filt(x, lo=None, hi=None, order=4):
    if lo: x = sosfilt(butter(order, lo, 'highpass', fs=SR, output='sos'), x, 0)
    if hi: x = sosfilt(butter(order, hi, 'lowpass', fs=SR, output='sos'), x, 0)
    return x
def loud(x, w=0.05):
    m = (x ** 2).mean(1); k = int(SR * w); return np.sqrt(uniform_filter1d(m, k, mode='constant').max() + 1e-12)
def cut(n, a, b, level=None, rate=1.0, lp=None, hp=None, fin=0.003, fout=0.08, pan=0.0, w=0.05):
    x = wav(n)[int(a * SR):int(b * SR)].copy()
    if rate != 1: i = np.arange(0, len(x) - 1, rate); x = np.stack([np.interp(i, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1)
    x = filt(x, hp, lp)
    f = min(len(x), max(1, int(fin * SR))); x[:f] *= np.linspace(0, 1, f)[:, None] ** 0.5; f = min(len(x), max(1, int(fout * SR))); x[-f:] *= (np.cos(np.linspace(0, np.pi / 2, f)) ** 2)[:, None]
    if level is not None: x *= db(level) / loud(x, w)
    if pan: x = x * np.array([min(1, 1 - pan), min(1, 1 + pan)])
    return x
def put(bus, x, t):
    i = int(round(t * SR)); s = max(0, -i); e = min(len(x), N - i); bus[i + s:i + e] += x[s:e]
S = lambda shot, sec=0.0: AT[shot] / 30 + sec
music, sfx, voice = (np.zeros((N, 2)) for _ in range(3))
duck, hush, part = [], [], []  # 音楽を下げる所・効果音を下げる所・声の高さの帯だけ引っこめる所 [時刻, 深さ dB, 長さ]

# ── 曲 ──
TH, STOP, BACK, LAST = S('b1'), S('cut'), S('e1a'), S('e2')
theme, hold = wav('bgm-theme'), wav('bgm-hold')
M = db(-3.0)
t = theme[:int((STOP - TH) * SR) + SR * 2].copy(); d = int(8.3333 * SR); t[:d] *= db(-1.5); t[d:] *= db(2.0); put(music, t * M, TH)   # 小節 0〜19（止まる所は、あとでテープのように落とす）
music[int((STOP + 1.6) * SR):] = 0
e = theme[int(46.6667 * SR):].copy(); e[:60] *= np.linspace(0, 1, 60)[:, None]; put(music, e * M * db(2.0), BACK)   # 小節 28〜29 と、最後の一撃の余韻
# 保留音楽。はじめは受付にふつうに流れ、巨獣が落ちたあとは遠くなる
fall = S('a2', 2.4); h = hold[:int(TH * SR)].copy(); far = filt(h, 320, 1700) * db(-5); k = np.clip((np.arange(len(h)) / SR - fall) / 0.25, 0, 1)[:, None]; h = h * (1 - k) + far * k; h[-int(.05 * SR):] *= np.linspace(1, 0, int(.05 * SR))[:, None]; h[:2400] *= np.linspace(0, 1, 2400)[:, None]
put(music, h * db(1.0), 0)
# シャッターの場面。小さな場内スピーカーから
a, b = S('d2', 0.85), S('d2') + LEN['d2'] / 30; h = filt(hold[int(8 * SR):int((8 + b - a) * SR)], 380, 3200) * db(-3); f = int(.35 * SR); h[:f] *= np.linspace(0, 1, f)[:, None]; h[-300:] *= np.linspace(1, 0, 300)[:, None]; put(music, h, a)
# 題名のあと。戦いの曲の終わり（ニ長調）に合わせて 2 半音上げる
a, b = S('e2', 1.75), DUR; r = 2 ** (2 / 12); x = hold[:int((b - a) * r * SR) + 10]; i = np.arange(0, len(x) - 1, r); h = np.stack([np.interp(i, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1); f = int(.9 * SR); h[:f] *= np.linspace(0, 1, f)[:, None]; f = int(.7 * SR); h[-f:] *= np.linspace(1, 0, f)[:, None]; put(music, h * db(0.5), a)

# ── 声 ──（素材の切り出し, 置く時刻）
V = -15.0; says = []
for n, a, b, t in [('v-hello', 0.03, 0.8, S('a1', 0.28)), ('v-stable', 0.02, 2.4, S('a2', 0.0)), ('v-stable', 2.38, 3.75, S('a2', 2.8)),
    ('v-mint-b', 2.42, 3.42, S('c2a', 0.17)), ('v-mint-b', 3.47, 4.55, S('c2b', 0.0)),
    ('v-raika-168', 1.15, 1.95, S('c6b', 0.0)), ('v-raika-168', 2.37, 3.45, S('c6b', 0.87)), ('v-raika-168', 5.82, 7.5, S('c7a', 0.68)),
    ('v-nez-a', 7.47, 9.45, S('d2', 1.07)), ('v-nez-a', 9.72, 10.95, S('d2', 3.32)), ('v-nez-a', 12.02, 13.9, S('e2', 2.52)), ('v-nez-a', 14.02, 15.45, S('e2', 4.52))]:
    x = cut(n, a, b, V + (3.2 if 'raika' in n else 3.2 if 'mint' in n else 0), fin=0.01, fout=0.06, hp=90, w=0.3); put(voice, x, t)
    # 深さ：[曲, 効果音, 声の高さの帯]。戦いの中と、足音や着地が重なる受付のはじめは深く
    d, h, p = (-7.0, -6.0, -12.0) if S('b1') <= t < STOP else (-6.0, -6.0, -11.0) if t < TH else (-3.0, -2.0, -7.0); long = len(x) / SR; duck.append((t, d, long)); hush.append((t, h, long)); part.append((t, p, long))
    says.append((n, t, len(x) / SR))

# ── 効果音 ── [素材, 切り出し, 時刻, 大きさ, ほか]
C = [
    ['se-desk', 0, 2.3, S('a1', 0.0), -27, {}], ['se-desk', 5.26, 5.98, S('a1', 0.22), -31, {}],
    # 遠くの足音が 2 回 → 巨獣が窓の外に落ちてくる → 寄ってくる
    ['se-land', 0.25, 1.3, S('a2', 0.93), -24, dict(lp=300, fout=0.6, pan=0.2)], ['se-land', 0.25, 1.3, S('a2', 1.6), -20, dict(lp=300, fout=0.6, pan=0.2)],
    ['se-cast', 5.2, 6.9, S('a2', 0.75), -30, dict(lp=900, fin=0.8)], ['se-land', 0.25, 3.5, S('a2', 2.37), -10, dict(fout=0.8)], ['se-break', 18.5, 21.5, S('a2', 2.38), -17, dict(lp=320, fout=1.0)], ['se-land', 7.05, 8.4, S('a2', 2.5), -29, {}],
    ['se-land', 0.25, 1.05, S('a2', 3.2), -17, dict(lp=420, fout=0.4)], ['se-land', 0.25, 1.05, S('a2', 3.67), -15.5, dict(lp=460, fout=0.4)], ['se-land', 11.05, 13.15, S('a2', 3.85), -19, dict(pan=0.25, fout=0.5)],
    # 襲来
    *[c for s, (a, b), (p, q) in (('b1', (0.18, 2.1), (0.02, 1.4)), ('b2', (8.12, 10.0), (7.0, 8.4)), ('b3', (15.52, 17.4), (13.98, 15.4))) for c in (['se-roar', a, b, S(s, 0.2), -13.5, dict(fout=0.45)], ['se-boss', p, q, S(s, 0.0), -16, dict(fout=0.6)], ['se-cutin', 3.72, 5.04, S(s, 0.05), -17.5, {}])],
    ['se-move', 7.08, 7.9, S('b4a', 0.0), -17, dict(pan=-0.1)], ['se-move', 9.12, 10.2, S('b4b', 0.0), -17, {}], ['se-move', 19.75, 20.4, S('b4c', 0.0), -17, {}], ['se-move', 15.56, 17.0, S('b4d', 0.0), -19, {}],
    ['se-land', 11.05, 13.15, S('b4e', 0.1), -20, dict(fout=0.6)], ['se-cast', 5.15, 6.95, S('c1a', -1.67), -18, dict(fin=0.5, fout=0.05)],
    # 突撃
    ['se-break', 18.5, 20.2, S('c1a', 0.0), -12.5, dict(fout=0.9)], ['se-move', 0.06, 1.9, S('c1a', 0.05), -24, {}], ['se-move', 7.08, 7.9, S('c1c', 0.0), -20, dict(rate=0.85)],
    ['se-move', 2.54, 3.3, S('c1c', 0.1), -22, {}], ['se-move', 6.05, 7.9, S('c1c', 0.80), -13, {}], ['se-break', 5.98, 7.6, S('c1c', 0.82), -14, dict(lp=4200, fout=0.8)], ['se-move', 9.12, 10.4, S('c1c', 0.2), -23, dict(pan=-0.4)], ['se-move', 18.66, 20.86, S('c1c', 0.1), -24, dict(pan=-0.3)], ['se-move', 15.56, 17.0, S('c1c', 0.3), -25, dict(pan=0.4)],
    # 予告 → 避ける
    ['se-glitch', 12.0, 14.0, S('c2a', 0.0), -27, dict(hp=300)], ['se-cast', 5.0, 6.9, S('c2b', -0.55), -22, dict(lp=2600, fin=0.5)], ['se-move', 2.54, 3.3, S('c2b', 0.62), -21, {}], ['se-boss', 0.02, 3.14, S('c2c', 0.42), -11, dict(fout=1.2)], ['se-break', 18.5, 20.5, S('c2c', 0.43), -17, dict(lp=600, fout=0.9)],
    # 装備
    ['se-move', 6.05, 6.9, S('c3a', -0.02), -14, {}], ['se-move', 9.12, 10.0, S('c3b', 0.0), -14.5, {}], ['se-move', 15.56, 16.7, S('c3c', 0.0), -16, {}], ['se-move', 19.75, 20.6, S('c3d', 0.0), -15, {}], ['se-move', 12.0, 13.2, S('c3e', 0.0), -14, {}], ['se-cast', 10.48, 11.2, S('c3f', 0.0), -14.5, dict(fout=0.2)],
    ['se-break', 5.98, 7.6, S('c3g', 0.0), -14.5, dict(fout=0.8)], ['se-move', 6.05, 7.9, S('c3g', 0.05), -18, {}], ['se-move', 9.12, 10.4, S('c3g', 0.15), -20, dict(pan=-0.4)], ['se-move', 19.75, 20.8, S('c3g', 0.2), -20, dict(pan=0.3)],
    # 戦場が変わる
    ['se-boss', 0.02, 2.4, S('c4a', 0.15), -14, dict(fout=0.9)], ['se-break', 12.0, 13.6, S('c4a', 0.6), -18, dict(fout=0.6)], ['se-boss', 7.0, 8.3, S('c4b', 0.0), -13.5, dict(fout=0.5)], ['se-boss', 13.98, 15.3, S('c4c', 0.0), -13, dict(fout=0.5)], ['se-break', 12.0, 14.0, S('c4d', 0.0), -13.5, dict(fout=0.8)],
    # 盾で炎を受ける・杖で回復する
    ['se-boss', 0.02, 1.0, S('h1', 0.0), -15.5, dict(fout=0.25)], ['se-move', 12.0, 13.4, S('h1', 0.1), -13, dict(fout=0.4)], ['se-move', 15.56, 17.0, S('h2', 0.02), -13.5, dict(fout=0.5)], ['se-prop', 15.98, 16.5, S('h2', 0.42), -28, dict(hp=500)],
    # 角を砕く
    ['se-move', 7.08, 7.9, S('c5', 0.02), -16, {}], ['se-break', 0.0, 3.3, S('c5', 0.29), -9.5, dict(fout=1.2)], ['se-cutin', 10.72, 11.62, S('c5', 0.46), -17, {}],
    # 大咆哮を止める
    ['se-cutin', 3.72, 5.04, S('c6a', -0.12), -16, {}], ['se-roar', 0.18, 2.2, S('c6a', 0.45), -20, dict(lp=1800, fout=0.8)], ['se-cast', 3.25, 6.95, S('c6c', 0.17 - 3.57), -18, dict(fin=0.6, fout=0.04)],
    ['se-move', 6.05, 7.9, S('c6b', 0.05), -23, dict(pan=-0.1)], ['se-move', 9.12, 10.4, S('c6b', 0.3), -23, dict(pan=-0.5)], ['se-move', 18.66, 20.86, S('c6b', 0.4), -25, dict(pan=-0.3)],
    ['se-break', 5.98, 9.2, S('c6c', 0.15), -10, dict(fout=1.2)], ['se-cutin', 7.42, 8.28, S('c6c', 0.27), -18, {}], ['se-cutin', 10.72, 11.62, S('c6c', 0.16), -18, {}], ['se-move', 6.05, 7.9, S('c6c', 1.29), -14.5, {}],
    # 押し合い
    ['se-clash', 0.10, 3.6, S('c7a', -0.03), -15.5, dict(fout=0.4)], ['se-clash', 11.52, 15.9, S('c7b', 1.24), -10, dict(fout=1.4)],
]
for n, a, b, t, lv, kw in C: put(sfx, cut(n, a, b, lv, **kw), t)
for t, d, l in ((S('c5', 0.29), -9, 0.42), (S('c6c', 0.15), -7, 0.3), (S('c2c', 0.42), -4, 0.4)): duck.append((t, d, l))

# ── まぜる ──
def curve(L):
    g = np.zeros(N); at, rel = int(.03 * SR), int(.22 * SR)
    for t, d, l in L:
        i, j = int(t * SR), int((t + l) * SR); c = np.zeros(N); c[max(0, i - at):i] = np.linspace(0, 1, at)[-i if i < at else 0:]; c[i:j] = 1; c[j:j + rel] = np.linspace(1, 0, rel)[:max(0, N - j)]; g = np.minimum(g, c * d)
    return db(g)[:, None]
G = curve(duck); bed = music * G + sfx * curve(hush)
# 声の子音が埋もれないよう、うしろの音の 500Hz〜5kHz だけをさらに引っこめる（低い音の勢いは残る）
EQ = butter(2, [500, 5000], 'bandpass', fs=SR, output='sos'); P = curve(part); carve = lambda q: q + sosfiltfilt(EQ, q, axis=0) * (P - 1)
bed = carve(bed)
# 映像が止まる所：曲も効果音も、テープが止まるように落ちる
L = 1.15; i0 = int(STOP * SR); n = int(L * SR); u = np.arange(n) / n; pos = i0 + np.cumsum((1 - u) ** 1.6); seg = np.stack([np.interp(pos, np.arange(N), bed[:, c]) for c in (0, 1)], 1); seg = seg * ((1 - u) ** 0.5)[:, None]
later = np.zeros_like(bed)
late = [
    ['se-glitch', 0.02, 0.5, S('cut', 0.0), -21, {}], ['se-glitch', 1.98, 2.3, S('cut', 0.17), -18, {}], ['se-glitch', 4.48, 4.72, S('cut', 0.36), -18, {}], ['se-desk', 8.1, 8.9, S('cut', 0.6), -24, dict(rate=0.78)],
    # シャッター
    ['se-prop', 0.0, 2.0, S('d2', 0.47 - 1.15), -11.5, dict(fout=0.6)], ['se-prop', 5.03, 6.9, S('d2', 2.9), -11.5, dict(fout=0.4)], ['se-prop', 10.05, 11.3, S('d2', 4.62), -12, dict(fout=0.3)], ['se-prop', 11.42, 13.3, S('d2', 5.32), -9, dict(fout=0.5)],
    ['se-land', 11.05, 13.15, S('d2', 1.65), -26, dict(lp=500, pan=0.3, fout=0.5)], ['se-roar', 0.18, 1.6, S('d2', 5.45), -21, dict(lp=520, pan=0.2, fout=0.4)], ['se-desk', 5.26, 5.98, S('d2', 0.82), -31, {}],
    # 畳みかけ
    ['se-boss', 7.0, 8.0, S('e1a', 0.0), -14, dict(fout=0.4)], ['se-boss', 13.98, 14.9, S('e1b', 0.0), -13, dict(fout=0.3)], ['se-move', 12.0, 13.2, S('e1c', 0.0), -14, {}], ['se-cast', 10.48, 11.0, S('e1c', 0.0), -17, dict(fout=0.15)], ['se-move', 7.08, 7.9, S('e1d', 0.05), -13, {}],
    ['se-cutin', 7.42, 8.28, S('e1e', -0.1), -19, {}], ['se-roar', 0.18, 1.3, S('e1f', 0.05), -12, dict(fout=0.25)], ['se-cast', 5.95, 6.95, S('e2', -0.95), -17, dict(fin=0.4, fout=0.03)],
    # 題名
    ['se-break', 18.5, 22.3, S('e2', 0.0), -11, dict(fout=1.6)], ['se-desk', 16.08, 16.6, S('e2', 1.05), -31, {}], ['se-desk', 17.74, 18.3, S('e2', 1.4), -31, {}], ['se-prop', 15.98, 16.7, S('e2', 1.87), -16, {}], ['se-prop', 19.3, 20.7, S('e2', 5.62), -19, {}], ['se-prop', 21.6, 22.3, S('e2', 7.03), -24, {}],
]
for q, a, b, t, lv, kw in late: put(later, cut(q, a, b, lv, **kw), t)
end = np.zeros_like(bed); j = int(S('d2') * SR); end[:i0] = bed[:i0]; end[i0:i0 + n] = seg; end[j:] += carve(music * G)[j:]
x = (end + later + voice)[:int(DUR * SR)]
x = filt(x, 28); f = int(.35 * SR); x[-f:] *= np.linspace(1, 0, f)[:, None]
os.makedirs('output/pv9', exist_ok=True)

# ── 大きさ ──（BS.1770 の測り方。48kHz の係数）
from scipy.signal import lfilter
def lufs(x):
    y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x, axis=0); y = lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], y, axis=0)
    w, st = int(.4 * SR), int(.1 * SR); c = np.vstack([[0, 0], np.cumsum(y ** 2, 0)]); p = np.array([(c[i + w] - c[i]).sum() / w for i in range(0, len(y) - w, st)]) + 1e-12; L = -0.691 + 10 * np.log10(p)
    q = p[L > -70]; r = -0.691 + 10 * np.log10(q.mean()) - 10; q = p[L > max(-70, r)]; return -0.691 + 10 * np.log10(q.mean()), L
def limit(x, top):
    """先読みのリミッター。4 倍に細かくして真のピークを見る"""
    up = resample_poly(x, 4, 1, axis=0); m = np.abs(up).max(1)[:len(x) * 4].reshape(-1, 4).max(1); need = np.minimum(1, top / np.maximum(m, 1e-9)); a = int(.004 * SR); q = minimum_filter1d(need, a * 2 + 1); q = uniform_filter1d(q, a)
    r = np.empty_like(q); s = 1.0; c = np.exp(-1 / (.09 * SR))
    for i in range(0, len(q), 24): v = q[i:i + 24].min(); s = v if v < s else 1 - (1 - s) * c ** 24 if 1 - (1 - s) * c ** 24 < v else v; r[i:i + 24] = s
    r = np.minimum(uniform_filter1d(r, 48), q); return x * r[:, None], r
gain = 1.0
for _ in range(5):
    y, r = limit(x * gain, db(-1.6)); v, L = lufs(y); gain *= db(np.clip(-14 - v, -8, 8))
y, r = limit(x * gain, db(-1.6)); v, L = lufs(y); tp = 20 * np.log10(np.abs(resample_poly(y, 4, 1, axis=0)).max())
sf.write('output/pv9/mix.wav', y, SR, subtype='PCM_16'); sf.write('output/pv9/mix-voice.wav', voice[:len(y)] * gain, SR, subtype='PCM_16')
print(f'{len(y) / SR:.2f} 秒  {v:.2f} LUFS  真のピーク {tp:.2f} dB  いちばん押さえた所 {20 * np.log10(r.min()):.1f} dB  押さえている割合 {(r < .84).mean() * 100:.0f}%')
for s in AT: a = int(AT[s] / 30 * 10); b = max(a + 1, int((AT[s] + LEN[s]) / 30 * 10)); q = L[max(0, a - 1):b]; print(f'{s}:{q.max():.0f}', end='  ')
print()
# 声が、うしろの音よりどれだけ大きいか（300〜3400Hz）。6dB より上なら聞き取れる見こみ
va, ba = filt(voice, 300, 3400), filt((end + later), 300, 3400)
print('声とうしろの差：', '  '.join(f'{n}@{t:.1f}s {10 * np.log10((va[int(t * SR):int((t + l) * SR)] ** 2).mean() / (ba[int(t * SR):int((t + l) * SR)] ** 2).mean()):+.1f}' for n, t, l in says))
