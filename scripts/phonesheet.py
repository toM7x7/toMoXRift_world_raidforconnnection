# スマホの絵を並べる： python scripts/phonesheet.py 390x844 [頭の番号 ...] [--cols 6] [--w 330]
import sys, glob, os
from PIL import Image, ImageDraw
a = sys.argv[1:]; size = a.pop(0)
cols = int(a[a.index('--cols') + 1]) if '--cols' in a else 6
w = int(a[a.index('--w') + 1]) if '--w' in a else 330
pre = [x for i, x in enumerate(a) if not x.startswith('--') and (i == 0 or not a[i - 1].startswith('--'))]
root = os.path.join(os.path.dirname(__file__), '..', 'output', 'phone')
fs = [f for f in sorted(glob.glob(f'{root}/{size}-*.jpg')) if not pre or any(os.path.basename(f)[len(size) + 1:].startswith(p) for p in pre)]
ims = [Image.open(f).convert('RGB') for f in fs]; h = int(w * ims[0].height / ims[0].width); rows = (len(ims) + cols - 1) // cols
S = Image.new('RGB', (cols * (w + 6), rows * (h + 20)), '#222'); d = ImageDraw.Draw(S)
for i, (im, f) in enumerate(zip(ims, fs)):
    x, y = i % cols * (w + 6), i // cols * (h + 20)
    S.paste(im.resize((w, h), Image.LANCZOS), (x, y + 16)); d.text((x + 3, y + 2), os.path.basename(f)[len(size) + 1:-4], fill='white')
o = os.path.join(root, f'_{size}{"-" + "-".join(pre) if pre else ""}.jpg'); S.save(o, quality=90); print(os.path.abspath(o), S.size, len(ims))
