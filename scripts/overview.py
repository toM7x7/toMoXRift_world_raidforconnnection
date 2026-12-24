"""eye.mjs の絵を場面ごとの一覧にする。 python scripts/overview.py 名前 → output/look/_o1.jpg〜"""
import sys, glob, os
from PIL import Image
n = sys.argv[1]; E = f'output/eye/{n}/'
P = [
 '01-spawn 02-lobby-left 03-lobby-right 04-lobby-back 05-lobby-host 06-lobby-desk 07-spawn-small 08-balcony 95-frost-lobby 95-storm-lobby 90-party 91-results',
 '10-intro 11-beast 12-telegraph 13-impact-01 13-impact-05 14-attack-02 15-ally 16-second 17-third 18-plaza-left 19-plaza-back 60-cast 61-cast-hit 62-part-02 63-stop-02 65-horn',
 '20-clash 21-clash-03 22-clash-end-03 30-turn-01 30-turn-03 30-turn-06 30-turn-09 30-turn-13 40-meta 41-console 42-port 43-verify',
 '50-dive 51-inner 52-core 53-target 54-sweep 55-inner-circle 66-judge 66-judge-lift 66-judge-slam 67-verdict 69-ban 69-stop-02',
 '70-act4 70-shutdown 71-kick 72-kick-04 73-restore-02 80-wait 80-jump 81-won-01 81-won-04 81-won-07 81-won-10 81-won-13 96-frost 96-storm 98-frost-break-02 98-storm-break-02 99-frost-down 99-storm-down',
]
for i, p in enumerate(P, 1):
    f = [E + x + '.png' for x in p.split() if os.path.exists(E + x + '.png')]; c = 3; w = 800; h = 450
    o = Image.new('RGB', (c * w, -(-len(f) // c) * h))
    for k, x in enumerate(f): o.paste(Image.open(x).convert('RGB').resize((w, h), Image.LANCZOS), (k % c * w, k // c * h))
    o.save(f'output/look/_o{i}.jpg', quality=88); print(i, len(f))
