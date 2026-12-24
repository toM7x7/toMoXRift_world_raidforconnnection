"""まぜたあとの音で、声が聞き取れるかを文字起こしで確かめる（人の耳の代わりにはならない）。 python scripts/pv9/hear.py [mix.wav]"""
import json, os, subprocess, sys, numpy as np, soundfile as sf
from scipy.signal import resample_poly
from faster_whisper import WhisperModel
sys.stdout.reconfigure(encoding='utf-8'); os.chdir(os.path.join(os.path.dirname(__file__), '../..'))
AT = json.loads(subprocess.check_output(['node', '-e', "import('./scripts/pv9/edl.js').then(m => console.log(JSON.stringify(m.AT)))"])); S = lambda k, sec=0.0: AT[k] / 30 + sec
x, sr = sf.read(sys.argv[1] if len(sys.argv) > 1 else 'output/pv9/mix.wav', always_2d=True); y = resample_poly(x.mean(1), 16000, sr).astype(np.float32)
m = WhisperModel('large-v3-turbo', device='cpu', compute_type='int8', cpu_threads=5, local_files_only=True)
for a, b, want in [(0, 6.6, 'ようこそ！ 現在、接続は、安定しています。'), (S('c2a', -0.2), S('c2a', 2.6), '足元、危ない！'), (S('c6b', -0.2), S('c6b', 2.6), '攻撃して、止めろー！'), (S('c7a', 0.2), S('c7a', 2.8), '押し返せー！'), (S('d2', 0.8), S('d2', 5.0), 'この先の映像は、準備中です。'), (S('e2', 2.1), S('e2', 6.5), 'みなさまの接続は、わたしが守ります。')]:
    s, _ = m.transcribe(y[int(a * 16000):int(b * 16000)], language='ja', beam_size=5, vad_filter=False); s = list(s); print(f'{a:5.1f}s  ねらい「{want}」 → ' + ' / '.join(f'{q.text}（{np.exp(q.avg_logprob):.2f}）' for q in s))
