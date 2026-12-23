# The pictures of the numbers the owner changed: pairs-part2.py <before folder> <part 2 folder (try-part2.mjs)> <out folder> <folder of shoot-new.mjs and setup-scroll.mjs>
import sys
from PIL import Image, ImageDraw, ImageFont
B, A, O, NEW = sys.argv[1:5]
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
 "6.3": (.74, .95, [("Before", f"{NEW}/main/key-light.png"), ("After", f"{NEW}/proto/key-light.png"), ("After, dark", f"{NEW}/proto/key-dark.png")]),
}
new = lambda n, t="light", p="p-": f"{NEW}/setup/390x844-{p}{n}-{t}.png"
# Each row: the setup's pages in order. "Before" is the whole old page, as tall as it was.
ROWS = {
 "7.5": [("Before: one page", f"{NEW}/main/alerts-light.png")] + [(f"{i}", new(n)) for i, n in enumerate(["alerts", "alerts-places", "alerts-distance", "alerts-warn1", "alerts-warn2", "alerts-warn3", "alerts-turnon"], 1)] + [("On: 1", new("alerts-on")), ("On: 2", new("alerts-details")), ("On: 3, dark", new("alerts-lastoff", "dark"))],
 "7.6": [("Before", f"{NEW}/main/account-light.png"), ("Account 1", new("account")), ("Account 2", new("account-risks1")), ("Before", f"{NEW}/main/location-light.png"), ("Location 1", new("location")), ("Location 2", new("location-warn")), ("Places 1", new("places")), ("Places 2, dark", new("places-list", "dark"))],
}
for num, pics in ROWS.items():
    per = 4; w, g, h = 390, 24, 54; ims = []
    for label, p in pics:
        i = Image.open(p).convert("RGB")
        if "main/alerts" in p: i = i.crop((0, 0, i.width, 4620))
        if "main/" in p and "alerts" not in p: i = i.crop((0, 0, i.width, 1900))
        ims.append((label, i.resize((w, round(i.height*w/i.width)), Image.LANCZOS)))
    # 7.5: the old page down the left, the new ones beside it.
    if num == "7.5":
        first, rest = ims[0], ims[1:]; cells = [(g, 0, *first)]; H = ims[1][1].height + h + g
        cells += [(g + (w+g)*(1 + k % 4), (k//4)*H, *x) for k, x in enumerate(rest)]
        size = (g + (w+g)*5, max(first[1].height + h + g, H*3))
    else:
        H = max(i.height for _, i in ims) + h + g; cells = [(g + (w+g)*(k % per), (k//per)*H, *x) for k, x in enumerate(ims)]; size = (g + (w+g)*per, H*((len(ims)+per-1)//per))
    s = Image.new("RGB", size, (110, 114, 122)); d = ImageDraw.Draw(s)
    for x, y, label, i in cells: d.text((x, y+12), label, fill="white", font=font); s.paste(i, (x, y+h))
    s.save(f"{O}/{num}.webp", quality=76, method=6); print(num, s.size)
for num, (t, e, pics) in P.items():
    ims = []
    for label, p in pics:
        i = Image.open(p).convert("RGB"); i = i.crop((0, round(i.height*t), i.width, round(i.height*e)))
        i = i.crop((0, 0, 640, i.height)) if num == "2.3" else i.resize((520, round(i.height*520/i.width)), Image.LANCZOS)
        ims.append((label, i))
    g, h = 24, 54; s = Image.new("RGB", (sum(i.width for _, i in ims) + g*(len(ims)+1), max(i.height for _, i in ims) + h + g), (110, 114, 122)); d = ImageDraw.Draw(s); x = g
    for label, i in ims: d.text((x, 12), label, fill="white", font=font); s.paste(i, (x, h)); x += i.width + g
    s.save(f"{O}/{num}.webp", quality=76, method=6); print(num, s.size)
