"""python sheet.py out.jpg cols cellwidth file [file ...]"""
import sys
from PIL import Image, ImageDraw
out,cols,cw=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); files=sys.argv[4:]
ims=[Image.open(f).convert('RGB') for f in files]
cells=[im.resize((cw,round(im.height*cw/im.width)),Image.LANCZOS) for im in ims]
rows=[cells[i:i+cols] for i in range(0,len(cells),cols)]
H=sum(max(c.height for c in r) for r in rows)
S=Image.new('RGB',(cw*cols,H),(20,20,20)); y=0; k=0; d=ImageDraw.Draw(S)
for r in rows:
    for j,c in enumerate(r):
        S.paste(c,(j*cw,y)); n=files[k].replace('\\','/').split('/')[-1]; d.rectangle((j*cw,y,j*cw+7*len(n)+6,y+14),fill=(0,0,0)); d.text((j*cw+3,y+2),n,fill=(255,255,0)); k+=1
    y+=max(c.height for c in r)
S.save(out,quality=88)
