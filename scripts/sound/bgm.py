"""戦闘の曲を、くり返せる形で public/ に置く。 python scripts/sound/bgm.py
   元は output/audio-work/sfx/bgm-theme.wav（144 拍／分、1 小節 1.6667 秒）。頭の 5 小節を前奏、小節 5〜28 をくり返す。
   mp3 は頭に無音が付くので、つなぎ目の後ろに 0.6 秒の続きを足しておき、再生側で loopStart / loopEnd を決める。"""
import os, subprocess, sys, numpy as np, soundfile as sf, imageio_ffmpeg
sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
x, sr = sf.read(f'{ROOT}/output/audio-work/sfx/bgm-theme.wav', always_2d=True)
BAR = 60 / 144 * 4; a, b = round(BAR * 5 * sr), round(BAR * 28 * sr)
n = int(.025 * sr); w = np.linspace(0, 1, n)[:, None]
y = x[:b].copy(); y[-n:] = y[-n:] * np.cos(w * np.pi / 2) + x[a - n:a] * np.sin(w * np.pi / 2)
y = np.concatenate([y, x[a:a + int(.6 * sr)]])
t = f'{ROOT}/output/audio-work/bgm-battle.wav'; sf.write(t, (y * .89 / np.abs(y).max()).astype(np.float32), sr)
f = f'{ROOT}/public/bgm-battle.mp3'
subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-y', '-v', 'error', '-i', t, '-ar', '44100', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '112k', f], check=True)
print(f'くり返し {a/sr:.4f}〜{b/sr:.4f} 秒　{os.path.getsize(f)/1024:.0f}KB')
# つなぎ目の段差：書き出した mp3 を読み戻して、くり返しの前後 2 サンプルの差を、ふだんの差と比べる
z = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-v', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', '44100', '-'], capture_output=True).stdout
z = np.frombuffer(z, np.float32); i, j = round(BAR * 5 * 44100), round(BAR * 28 * 44100)
print('つなぎ目の差', abs(z[j - 1] - z[i]), 'ふだんの差（99%）', np.percentile(np.abs(np.diff(z)), 99))
