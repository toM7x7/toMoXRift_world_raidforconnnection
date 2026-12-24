"""コマの一覧を作る。 python scripts/pv9/sheets.py cut-draft [何コマおき] → output/pv9/review/NN.jpg（1 枚 36 コマ、左上にコマ番号と場面名）"""
import json, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont
R = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')); os.chdir(R)
d, step = sys.argv[1] if len(sys.argv) > 1 else 'cut-draft', int(sys.argv[2]) if len(sys.argv) > 2 else 6
T = json.loads(subprocess.run(['node', '-e', "import('./scripts/pv9/edl.js').then(m=>console.log(JSON.stringify({S:m.SEQ,A:m.AT,T:m.TOTAL})))"], capture_output=True, text=True, check=True).stdout)
name = lambda f: next(n for n, l in reversed(T['S']) if f >= T['A'][n]); F = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 17)
out = 'output/pv9/review'; os.makedirs(out, exist_ok=True); [os.remove(os.path.join(out, x)) for x in os.listdir(out) if x.endswith('.jpg')]
fr = list(range(0, T['T'], step)); C, Rw, w, h, top = 6, 6, 426, 240, 22
for k in range(0, len(fr), C * Rw):
    S = Image.new('RGB', (C * w, Rw * (h + top)), '#101010'); g = ImageDraw.Draw(S)
    for i, f in enumerate(fr[k:k + C * Rw]):
        im = Image.open(f'output/pv9/{d}/{f:05d}.jpg'); im.draft('RGB', (w * 2, h * 2)); x, y = i % C * w, i // C * (h + top); S.paste(im.convert('RGB').resize((w - 4, h - 2)), (x + 2, y + top)); g.text((x + 6, y + 2), f'{f}   {f / 30:.2f}s   {name(f)}+{f - T["A"][name(f)]}', '#ffe27a', F)
    S.save(f'{out}/{k // (C * Rw) + 1:02d}.jpg', quality=88)
print(len(fr), 'コマ', len(os.listdir(out)), '枚')
