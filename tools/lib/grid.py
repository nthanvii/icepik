# grid.py <out.jpg> <row height> <per row> <pictures…>
import sys
from PIL import Image, ImageDraw
out,h,per=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); ims=[]
for p in sys.argv[4:]:
    i=Image.open(p).convert("RGB"); i=i.resize((round(i.width*h/i.height),h),Image.LANCZOS); ims.append(i)
rows=[ims[k:k+per] for k in range(0,len(ims),per)]
s=Image.new("RGB",(max(sum(i.width+8 for i in r) for r in rows),(h+8)*len(rows)),(200,40,200))
for y,r in enumerate(rows):
    x=0
    for i in r: s.paste(i,(x,y*(h+8))); x+=i.width+8
s.save(out,quality=88); print(s.size)
