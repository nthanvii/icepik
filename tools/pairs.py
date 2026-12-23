# The before and after pictures of REVIEW.md: pairs.py <before folder> <after folder> <out folder>
import sys, os
from PIL import Image, ImageDraw, ImageFont
B, A, O = sys.argv[1:4]; os.makedirs(O, exist_ok=True)
F = next((p for p in ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"] if os.path.exists(p)), None)
font = ImageFont.truetype(F, 30) if F else ImageFont.load_default(30)
# number: (before, after or None, top and bottom kept, in parts of the height)
P = {
 "1.1": ("name", "name", 0, .42), "1.2": ("profile", "profile", 0, .6),
 "2.1": ("reports-search", "reports-search", 0, 1), "2.2": ("x-empty", "x-empty", 0, .62), "2.3": ("desktop:y-list-bottom", "desktop:y-list-bottom", 0, 1),
 "3.1": ("alert", "alert", .4, 1), "3.2": ("y-mine-delete", "y-mine-delete", .4, 1), "3.3": ("y-mine", "y-mine", .4, 1),
 "4.1": ("e-photo-two", "e-photo-two", 0, 1), "4.2": ("report-nearby", "report-nearby", 0, .6), "4.3": ("y-report-details", "y-report-details", .55, 1), "4.4": ("y-report-details", "y-report-details", .55, 1),
 "5.1": ("settings-alerts", "alerts", 0, 1), "5.2": ("settings-general", "settings-general", 0, 1), "5.3": ("settings", "settings", 0, .75), "5.4": ("settings-privacy", "settings-privacy", 0, .85), "5.5": ("alerts", "alerts", 0, 1), "5.6": ("settings-places", None, 0, .7),
 "6.1": ("newkey", "newkey", 0, .8), "6.2": ("e-username-left", "e-username-left", 0, 1),
 "7.1": ("setup-location", "setup-location", 0, .4), "7.2": ("y-setup-login", "y-setup-login", 0, 1), "7.3": ("e-places-end", "e-places-end", .3, 1), "7.4": ("setup-places", None, 0, .62),
 "8.1": ("rights-details", "rights-details", 0, 1), "8.2": ("rights", None, 0, .5),
 "9.1": ("reports-nearby", "reports-nearby", 0, 1), "9.2": ("setup-theme", "setup-theme", 0, .62),
}
def load(d, n, t, b):
    k, n = n.split(":") if ":" in n else ("phone", n)
    base = f"{d}/{k}/{n}-light"; im = Image.open(base + (".png" if os.path.exists(base + ".png") else ".webp")).convert("RGB")
    im = im.crop((0, round(im.height*t), im.width, round(im.height*b)))
    if k == "desktop": im = im.crop((0, 0, 640, im.height))
    if k == "phone": im = im.resize((585, round(im.height*585/im.width)), Image.LANCZOS)
    return im
for num, (b, a, t, e) in P.items():
    ims = [("Before" if a else "Today", load(B, b, t, e))] + ([("After", load(A, a, t, e))] if a else [])
    g, h = 24, 56; W = sum(i.width for _, i in ims) + g*(len(ims)+1); H = max(i.height for _, i in ims) + h + g
    s = Image.new("RGB", (W, H), (110, 114, 122)); d = ImageDraw.Draw(s); x = g
    for label, i in ims: d.text((x, 12), label, fill="white", font=font); s.paste(i, (x, h)); x += i.width + g
    s.save(f"{O}/{num}.webp", quality=72, method=6)
