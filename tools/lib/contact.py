# A quick contact sheet to look at: contact.py out.jpg cols height file...
import sys
from PIL import Image, ImageDraw
out, cols, h, *files = sys.argv[1:]
cols, h = int(cols), int(h)
ims = []
for f in files:
    im = Image.open(f).convert("RGB"); im = im.resize((round(im.width*h/im.height), h), Image.LANCZOS); ims.append((f, im))
rows = [ims[i:i+cols] for i in range(0, len(ims), cols)]
W = max(sum(i.width+10 for _, i in r) for r in rows); H = len(rows)*(h+10)
sheet = Image.new("RGB", (W, H), (120,120,130)); y = 0
for r in rows:
    x = 0
    for _, i in r: sheet.paste(i, (x, y)); x += i.width+10
    y += h+10
sheet.save(out, quality=88)
