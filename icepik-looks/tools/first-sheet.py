# The first sheet: home on a phone, one row per look, dark and light.
#   python3 first-sheet.py <pictures> <out.webp>
import sys
from PIL import Image, ImageDraw, ImageFont
src, out = sys.argv[1:]
LOOKS = ["1 Meltwater", "2 Crosswalk", "3 Foldout", "4 Huddle"]
F = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
w, h, gap, head = 640, 1385, 40, 96
img = Image.new("RGB", (2 * w + 3 * gap, 4 * (h + head) + gap), (120, 125, 133))
d = ImageDraw.Draw(img)
for i, name in enumerate(LOOKS):
    y = i * (h + head)
    d.text((gap, y + 22), name, font=ImageFont.truetype(F, 50), fill="white")
    for k, mode in enumerate(("dark", "light")):
        im = Image.open(f"{src}/{name.lower().replace(' ', '-')}/home-phone-{mode}.webp").convert("RGB").resize((w, h), Image.LANCZOS)
        img.paste(im, (gap + k * (w + gap), y + head))
img.save(out, quality=84, method=5)
