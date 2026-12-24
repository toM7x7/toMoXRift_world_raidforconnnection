"""カットインの顔の絵を仕上げる。撮影台の透けた PNG（output/eye/cut-raw）→ public/cut-*.webp
   ・敵は画面の右に置いて左を向かせる（字の無い相手だけ左右を返す）
   ・陰の側へ相手の色を足し、明暗をはっきりさせ、陰に網点を敷く
   ・ふちに白と濃い色の線を回して、帯の上で形が立つようにする
   python scripts/cut-art.py [名前…]"""
import sys, os, json, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_edt
sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.join(os.path.dirname(__file__), '..')
RAW, OUT = os.path.join(ROOT, 'output/eye/cut-raw'), os.path.join(ROOT, 'public')
W, H = 1024, 640
BIG = 1280, 800  # 角まで入る巨獣の絵
# 出力名: (元の絵, 左右を返す, 陰の色, ふちの色, 切り出し x0 y0 x1 y1（元の割合）, 目の位置（元の割合）)
ART = {
  'magma-1': ('magma-1', 1, '#5a0d2c', '#ffd9a0', (0.0, .0, .9, .9), (.42, .635)),
  'magma-2': ('magma-2', 1, '#5a0d2c', '#ffd9a0', (0.0, .0, .9, .9), (.39, .49)),
  'frost-1': ('frost-1', 1, '#142a86', '#e2fdff', (0.0, .0, .9, .9), (.456, .60)),
  'frost-2': ('frost-2', 1, '#142a86', '#e2fdff', (0.0, .0, .9, .9), (.453, .5625)),
  'storm-1': ('storm-1', 1, '#3b1480', '#fff3b8', (0.0, .05, .9, .95), (.461, .65)),
  'storm-2': ('storm-2', 1, '#3b1480', '#fff3b8', (0.0, .05, .9, .95), (.466, .5425)),
  # 角を壊したあとの顔。引きの絵（-2）と同じ構図
  'magma-4': ('magma-4', 1, '#5a0d2c', '#ffd9a0', (0.0, .0, .9, .9), (.39, .49)),
  'frost-4': ('frost-4', 1, '#142a86', '#e2fdff', (0.0, .0, .9, .9), (.453, .5625)),
  'storm-4': ('storm-4', 1, '#3b1480', '#fff3b8', (0.0, .05, .9, .95), (.466, .5425)),
  # 部位破壊の帯に出す、腕・翼・腕輪の寄り
  'magma-3': ('magma-3', 0, '#5a0d2c', '#ffd9a0', (0.0, .0, 1.0, 1.0), (.42, .5)),
  'frost-3': ('frost-3', 0, '#142a86', '#e2fdff', (0.0, .0, 1.0, 1.0), (.4, .5)),
  'storm-3': ('storm-3', 0, '#3b1480', '#fff3b8', (0.0, .0, 1.0, 1.0), (.3, .5)),
  'judge-3': ('judge-3', 0, '#35106e', '#f2ddff', (0.0, .0, 1.0, 1.0), (.47, .32)),
  'judge-4': ('judge-4', 0, '#35106e', '#f2ddff', (0.08, .04, 1.0, .96), (.5, .42)),
  'judge':   ('judge-2', 0, '#35106e', '#f2ddff', (0.0, .0, 1.0, 1.0), (.5, .58)),
  'nez-1':   ('nez-1', 0, '#0d4b63', '#d9fff6', (0.0, .0, 1.0, 1.0), (.49, .47)),
  'nez-2':   ('nez-2', 0, '#6a0820', '#ffd0c0', (0.0, .0, 1.0, 1.0), (.47, .45)),
  'nez-3':   ('nez-3', 0, '#5a0a28', '#ffd0c0', (0.0, .0, 1.0, 1.0), (.485, .39)),
  'whale':   ('whale-1', 1, '#0f2f86', '#e6f7ff', (0.0, .0, 1.0, 1.0), (.245, .47)),
  'raika':   ('raika-1', 0, '#8a2a08', '#ffffff', (0.0, .0, 1.0, 1.0), (.56, .49)),
  'mint':    ('mint-1', 0, '#0a5a52', '#ffffff', (0.0, .0, 1.0, 1.0), (.55, .5)),
  'shell':   ('shell-1', 0, '#12267e', '#ffffff', (0.0, .0, 1.0, 1.0), (.55, .48)),
}
rgb = lambda s: np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)], float) / 255
want = sys.argv[1:] or list(ART)
meta = {}
for name in want:
    src, flip, shade, line, (x0, y0, x1, y1), eye = ART[name]
    W, H = BIG if name[-2:] in ('-1', '-2', '-3', '-4') and name[:3] not in ('nez', 'jud') else (1024, 640)
    im = Image.open(f'{RAW}/{src}.png').convert('RGBA')
    w, h = im.size
    im = im.crop((int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h))).resize((W * 2, H * 2), Image.LANCZOS)
    a = np.asarray(im).astype(float) / 255
    if flip: a = a[:, ::-1]
    c, m = a[..., :3], a[..., 3]
    # 光だけの所（審判官の木槌の光など）は、うすく残す
    solid = np.clip((m - .55) / .3, 0, 1)
    solid = gaussian_filter(solid, 1.0)
    lum = c @ np.array([.3, .59, .11])
    # 明暗：S 字で締め、陰に相手の色、明るい所は少し温かく
    s = np.clip(lum, 0, 1); k = s * s * (3 - 2 * s)
    c = c * ((.55 * k + .45 * s) / np.maximum(s, 1e-3))[..., None]
    dark = np.clip(1 - lum / .42, 0, 1)[..., None]
    c = c * (1 - .42 * dark) + rgb(shade) * (.42 * dark)
    # 色を濃く
    g = c.mean(-1, keepdims=True); c = np.clip(g + (c - g) * 1.22, 0, 1)
    # 陰の網点：45 度、陰が深いほど大きい
    yy, xx = np.mgrid[0:H * 2, 0:W * 2]; p = 11.0
    u, v = (xx + yy) / p, (xx - yy) / p
    dot = np.hypot((u % 2) - 1, (v % 2) - 1)
    r = np.clip(.95 - gaussian_filter(lum, 5) / .30, 0, .82)
    ink = np.clip((r - dot) * 3.5, 0, 1)[..., None] * .55
    c = c * (1 - ink) + rgb(shade) * .62 * ink
    # 輪郭：内側に細い光、外側に白、その外に濃い色
    out = distance_transform_edt(solid < .5)
    ring = lambda a0, a1, soft=1.4: np.clip((out - a0) / soft + .5, 0, 1) * np.clip((a1 - out) / soft + .5, 0, 1)
    white, deep = ring(0, 9), ring(9, 19)
    alpha = np.maximum(solid, np.maximum(white, deep * .92))
    body = solid[..., None]
    col = c * body + (1 - body) * (rgb(line) * (white / np.maximum(white + deep, 1e-3))[..., None] + rgb(shade) * .35 * (deep / np.maximum(white + deep, 1e-3))[..., None])
    glow = np.clip(m, 0, 1) * (1 - alpha) * .8
    col = np.where((alpha < .02)[..., None], c, col)
    al = np.clip(alpha + glow, 0, 1)
    # 絵の端は断ち落とさず、下と外側だけやわらかく消す
    q = Image.fromarray((np.dstack([np.clip(col, 0, 1), al]) * 255 + .5).astype(np.uint8), 'RGBA').resize((W, H), Image.LANCZOS)
    f = f'{OUT}/cut-{name}.webp'
    q.save(f, 'WEBP', quality=84, alpha_quality=88, method=6)
    ex = (eye[0] - x0) / (x1 - x0); ey = (eye[1] - y0) / (y1 - y0)
    meta[name] = [round(1 - ex if flip else ex, 3), round(1 - ey, 3)]
    print(name, os.path.getsize(f) // 1024, 'KB eye', meta[name])
