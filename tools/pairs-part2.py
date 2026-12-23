# The pictures of the numbers the owner changed: pairs-part2.py <before folder> <part 2 folder (try-part2.mjs)> <out folder>
import sys
from PIL import Image, ImageDraw, ImageFont
B, A, O = sys.argv[1:4]
font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 28)
b = lambda n, k="phone": f"{B}/{k}/{n}-light.png"
a = lambda n, k="phone", t="light": f"{A}/{k}/{n}-{t}.png"
# number: (top, bottom kept, [(label, picture)…])
P = {
 "1.1": (0, .42, [("Before", b("name")), ("After", a("p-name"))]),
 "2.3": (0, 1, [("Before", b("home", "desktop")), ("After, with an X", a("p-card", "desktop")), ("After closing it", a("p-card-closed", "desktop"))]),
 "4.1": (0, 1, [("Before", b("e-photo-two")), ("First new photo", a("p-photo-tall-1")), ("Second new photo", a("p-photo-tall-2")), ("Looking again", a("p-photo-tall-both"))]),
 "4.4": (.55, 1, [("Before", b("e-counter")), ("After", a("p-counter")), ("After, dark", a("p-counter", t="dark"))]),
 "5.4": (0, .66, [("Delete my account", a("p-delete")), ("Clear: holding", a("p-clear-holding")), ("Letting go early", a("p-clear-early")), ("After 5 seconds", a("p-clear-question")), ("Delete: after 10 seconds", a("p-delete-password"))]),
 "7.1": (0, .4, [("Before", b("setup-account")), ("After", a("p-setup-account"))]),
 "7.2": (0, 1, [("Before", b("setup-account")), ("After", a("p-setup-account")), ("After, dark", a("p-setup-account", t="dark"))]),
}
for num, (t, e, pics) in P.items():
    ims = []
    for label, p in pics:
        i = Image.open(p).convert("RGB"); i = i.crop((0, round(i.height*t), i.width, round(i.height*e)))
        i = i.crop((0, 0, 640, i.height)) if num == "2.3" else i.resize((520, round(i.height*520/i.width)), Image.LANCZOS)
        ims.append((label, i))
    g, h = 24, 54; s = Image.new("RGB", (sum(i.width for _, i in ims) + g*(len(ims)+1), max(i.height for _, i in ims) + h + g), (110, 114, 122)); d = ImageDraw.Draw(s); x = g
    for label, i in ims: d.text((x, 12), label, fill="white", font=font); s.paste(i, (x, h)); x += i.width + g
    s.save(f"{O}/{num}.webp", quality=76, method=6); print(num, s.size)
