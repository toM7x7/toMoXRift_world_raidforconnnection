"""seq.mjs で撮ったコマを場面ごとに 1 枚に並べる。 python scripts/strip.py 出力名"""
import glob,os,re,sys
from PIL import Image
d=os.path.join(os.path.dirname(__file__),'../output/eye',sys.argv[1],'')
keys=sorted({re.sub(r'-\d+\.png$','',os.path.basename(p)) for p in glob.glob(d+'*-[0-9][0-9].png')})
for k in keys:
    f=sorted(glob.glob(d+k+'-[0-9][0-9].png')); n=len(f); c=6 if n>16 else 4
    w=1920//c if n>1 else 960; h=w*9//16
    im=Image.new('RGB',(w*min(c,n),h*((n+c-1)//c)))
    for i,p in enumerate(f): im.paste(Image.open(p).convert('RGB').resize((w,h),Image.LANCZOS),(i%c*w,i//c*h))
    im.save(d+'_'+k+'.jpg',quality=88)
print(keys)
