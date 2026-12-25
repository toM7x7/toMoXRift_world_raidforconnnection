"""Codex の Sound で作った長い録音（output/audio-work/sfx/*.wav）から、使う所だけを切り出して public/ に置く。
   python scripts/sound/slice.py [名前…]      … public/ 用の mp3
   python scripts/sound/slice.py --pv         … PV 用の wav（output/pv9/audio/）
   窓の中で実際に鳴っている所を探して切るので、時刻は大まかでよい。"""
import sys, os, subprocess, numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt, resample_poly
sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
SRC, OUT = f'{ROOT}/output/audio-work/sfx', f'{ROOT}/public'
import imageio_ffmpeg
FF = imageio_ffmpeg.get_ffmpeg_exe()
V = dict(kind='voice'); S = dict(kind='se')
# 名前: (元, 始まり, 終わり, 種類, 目標の大きさ dB, そのほか)
CUT = {
  # ── 受付AI の声 ──
  'v-hello':   ('v-nez-a', 0.0, 2.1, V), 'v-stable': ('v-nez-a', 2.3, 6.9, V), 'v-intrude': ('v-nez-a', 15.6, 20.1, V),
  'v-caged':   ('v-nez-a', 20.1, 24.0, V), 'v-threat': ('v-nez-a', 24.0, 29.4, V),
  'v-verdict': ('v-nez-b', 0.0, 5.2, V), 'v-shutdown': ('v-nez-b', 9.3, 14.6, V),
  'v-erase':   ('v-nez-c', 6.2, 10.1, V), 'v-back': ('v-nez-c', 0.0, 6.2, V), 'v-zero': ('v-nez-c', 10.2, 16.7, V), 'v-burst': ('v-nez-c', 21.0, 25.2, V),
  # ── カットイン ──
  'se-cut-foe': ('se-cutin', 0.0, 1.6, S), 'se-cut-boss': ('se-cutin', 3.4, 5.4, S), 'se-cut-ally': ('se-cutin', 7.2, 8.6, S), 'se-cut-win': ('se-cutin', 10.5, 12.0, S),
  # ── 襲来・咆哮（種類ごと） ──
  'se-land-magma': ('se-boss', 0.0, 3.3, S), 'se-land-frost': ('se-boss', 6.9, 11.7, S), 'se-land-storm': ('se-boss', 13.9, 18.9, S),
  'se-roar-magma': ('se-roar', 0.1, 4.6, S), 'se-roar-frost': ('se-roar', 8.0, 12.2, S), 'se-roar-storm': ('se-roar', 15.4, 21.0, S),
  # ── 部位破壊・止めた・床・溜め・決着 ──
  'se-crack': ('se-break', 0.0, 3.4, S), 'se-stop': ('se-break', 5.9, 9.4, S), 'se-fall': ('se-break', 11.9, 15.9, S),
  'se-charge': ('se-cast', 1.2, 8.1, S), 'se-push': ('se-clash', 11.4, 16.2, S),
  # ── 武器を振る ──
  'se-swing': ('se-move', 0.0, 0.9, S),
  # ── 乱れ・警報・受付 ──
  'se-glitch-1': ('se-glitch', 0.0, 0.6, S), 'se-glitch-2': ('se-glitch', 4.4, 6.1, S), 'se-alarm': ('se-glitch', 11.9, 15.8, S), 'se-call': ('se-desk', 0.0, 2.6, S),
}
LOUD = {'voice': -19.0, 'se': -15.0}
def live(y, sr, floor):
    h = int(sr * .01); r = 20 * np.log10(np.array([np.sqrt((y[i:i + h] ** 2).mean()) for i in range(0, max(1, len(y) - h), h)]) + 1e-9)
    on = np.where(r > r.max() - floor)[0]
    return on[0] * h, (on[-1] + 1) * h, r
def cut(name, wav=False):
    src, a, b, opt = CUT[name][:4]
    x, sr = sf.read(f'{SRC}/{src}.wav', always_2d=True)
    x = x[int(a * sr):int(b * sr)]
    voice = opt['kind'] == 'voice'
    y = x.mean(1)
    p, q, _ = live(y, sr, 34 if voice else 40)
    pre, post = (int(.03 * sr), int(.10 * sr)) if voice else (int(.004 * sr), int(.05 * sr))
    p, q = max(0, p - pre), min(len(y), q + post)
    y = y[p:q].copy()
    y = sosfiltfilt(butter(2, 95 if voice else 28, 'hp', fs=sr, output='sos'), y)
    n = int(.006 * sr if not voice else .012 * sr); m = min(len(y) // 4, int((.05 if voice else .16) * sr))
    y[:n] *= np.linspace(0, 1, n); y[-m:] *= np.linspace(1, 0, m) ** 1.5
    # 大きさ：声は話している所の実効値、効果音はいちばん大きい 0.4 秒でそろえる
    h = int(sr * .4); e = [np.sqrt((y[i:i + h] ** 2).mean()) for i in range(0, max(1, len(y) - h), h // 4)] or [np.sqrt((y ** 2).mean())]
    ref = np.sqrt(np.mean(np.sort(np.square(e))[len(e) // 3:])) if voice else max(e)
    y *= 10 ** (LOUD[opt['kind']] / 20) / max(ref, 1e-6)
    pk = np.abs(y).max()
    if pk > .89: y = np.tanh(y / pk * 1.35) / np.tanh(1.35) * .89 if pk > 1.3 else y * .89 / pk
    os.makedirs(f'{ROOT}/output/pv9/audio', exist_ok=True)
    w = f'{ROOT}/output/pv9/audio/{name}.wav'; sf.write(w, y.astype(np.float32), sr)
    if not wav:
        f = f'{OUT}/{name}.mp3'
        subprocess.run([FF, '-y', '-v', 'error', '-i', w, '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '64k' if voice else '80k', f], check=True)
        print(f'{name:16s} {len(y)/sr:4.2f}s  peak {np.abs(y).max():.2f}  {os.path.getsize(f)/1024:.0f}KB')
if __name__ == '__main__':
    names = [a for a in sys.argv[1:] if not a.startswith('--')] or list(CUT)
    for n in names: cut(n)
