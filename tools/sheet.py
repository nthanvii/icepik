# The comparison sheets: one screen in all four looks, labelled.
#   python3 sheet.py <pictures> <out> [screen …]
# <pictures>/<number>-<name>/<screen>-<size>-<mode>.webp  (shoot.mjs)
# Phone sheets are two by two, desktop sheets one under the other, so both can
# be compared on a phone.
import os, sys
from PIL import Image, ImageDraw, ImageFont
LOOKS = [("1", "Meltwater"), ("2", "Crosswalk"), ("3", "Foldout"), ("4", "Huddle")]
SCREENS = {"home": "Home", "reports": "Reports list", "alert": "Alert card", "report": "Report form",
           "settings": "Settings", "login": "Log in", "theme": "Theme step of the setup"}
src, out, *only = sys.argv[1:]
os.makedirs(out, exist_ok=True)
def font(size, bold=True):
    for f in (["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"] if bold else ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]) + ["/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"]:
        if os.path.exists(f): return ImageFont.truetype(f, size)
    return ImageFont.load_default(size)
def sheet(screen, size, mode):
    bg, ink = ((38, 41, 46), (255, 255, 255)) if mode == "dark" else ((222, 225, 229), (20, 23, 28))
    w = 700 if size == "phone" else 1440
    pics = []
    for n, name in LOOKS:
        path = f"{src}/{n}-{name.lower()}/{screen}-{size}-{mode}.webp"
        if not os.path.exists(path): print("missing", path); return False
        im = Image.open(path).convert("RGB")
        pics.append((f"{n}  {name}", im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)))
    cols = 2 if size == "phone" else 1
    gap, head, top = 40, 92, 96
    h = pics[0][1].height
    rows = -(-len(pics) // cols)
    img = Image.new("RGB", (cols * w + (cols + 1) * gap, top + rows * (h + head) + gap), bg)
    d = ImageDraw.Draw(img)
    d.text((gap, 30), f"{SCREENS[screen]}, {size}, {mode}", font=font(38, False), fill=ink)
    for i, (label, im) in enumerate(pics):
        x, y = gap + (i % cols) * (w + gap), top + (i // cols) * (h + head)
        d.text((x, y + 18), label, font=font(50), fill=ink)
        img.paste(im, (x, y + head))
    img.save(f"{out}/{screen}-{size}-{mode}.webp", quality=82, method=5)
    return True
made = sum(sheet(s, size, mode) for s in (only or SCREENS) for size in ("phone", "desktop") for mode in ("dark", "light"))
print(made, "sheets in", out)
