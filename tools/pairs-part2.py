# The pictures of the numbers the owner changed: pairs-part2.py <before folder> <part 2 folder (try-part2.mjs)> <out folder> <folder of shoot-new.mjs and setup-scroll.mjs>
import sys
from PIL import Image, ImageDraw, ImageFont
B, A, O, NEW = sys.argv[1:5]
font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 28)
b = lambda n, k="phone": f"{B}/{k}/{n}-light.png"
a = lambda n, k="phone", t="light": f"{A}/{k}/{n}-{t}.png"
acc = lambda t: f"{NEW}/setup/390x844-p-account-choose-0-{t}.png"
# number: (top, bottom kept, [(label, picture)…])
P = {
 "1.1": (0, .42, [("Before", b("name")), ("After", a("p-name"))]),
 "2.3": (0, 1, [("Before", b("home", "desktop")), ("After, with an X", a("p-card", "desktop")), ("After closing it", a("p-card-closed", "desktop"))]),
 "4.1": (0, 1, [("Before", b("e-photo-two")), ("First new photo", a("p-photo-tall-1")), ("Second new photo", a("p-photo-tall-2")), ("Looking again", a("p-photo-tall-both"))]),
 "4.4": (.55, 1, [("Before", b("e-counter")), ("After", a("p-counter")), ("After, dark", a("p-counter", t="dark"))]),
 "5.4": (0, .66, [("Delete my account", a("p-delete")), ("Clear: holding", a("p-clear-holding")), ("Letting go early", a("p-clear-early")), ("After 5 seconds", a("p-clear-question")), ("Delete: after 10 seconds", a("p-delete-password"))]),
 "7.1": (0, .4, [("Before", b("setup-account")), ("After", acc("light"))]),
 "7.2": (0, 1, [("Before", b("setup-account")), ("After", acc("light")), ("After, dark", acc("dark"))]),
 "6.3": (.74, .95, [("Before", f"{NEW}/main/key-light.png"), ("After", f"{NEW}/proto/key-light.png"), ("After, dark", f"{NEW}/proto/key-dark.png")]),
}
new = lambda n, t="light", p="p-": f"{NEW}/setup/390x844-{p}{n}-{t}.png"
desk = lambda n, t="light", p="p-": f"{NEW}/setup/1280x800-{p}{n}-{t}.png"
main = lambda n: f"{NEW}/maindesk/{n}-light.png"
tall = f"{NEW}/setup/390x1420-p-alerts-warn-light.png"
# Rows of pictures, phone first, then desktop: the dialog alone. The old one-page Alerts is as tall as it was.
ROWS = {
 "7.5": [
  [("Phone before: one page", f"{NEW}/main/alerts-light.png"), ("Phone 1", new("alerts-ask")), ("Phone 2", new("alerts-distance")), ("Phone 3: scrolls", tall), ("On: 1", new("alerts-on")), ("On: 2, dark", new("alerts-options", "dark"))],
  [("Desktop before: one page", main("alerts")), ("Desktop 1", desk("alerts-ask")), ("Desktop 2: scrolls", desk("alerts-warn"))],
  [("Desktop 2, at the end", desk("alerts-warn-end")), ("Desktop, on", desk("alerts-on")), ("Desktop 1, dark", desk("alerts-ask", "dark"))]],
 "7.6": [
  [("Phone before", f"{NEW}/main/account-light.png"), ("Account 1", new("account-choose-0")), ("Account 2", new("account-risks-0")), ("Account 2, Log in", new("account-risks-1"))],
  [("Phone before", f"{NEW}/main/location-light.png"), ("Location", new("location")), ("Places 1", new("places-note")), ("Places 2, dark", new("places-list", "dark"))],
  [("Desktop before", main("account")), ("Account", desk("account-choose-0")), ("Account, Log in", desk("account-choose-1"))],
  [("Location", desk("location")), ("Places", desk("places-note")), ("Account, dark", desk("account-choose-1", "dark"))]],
}
for num, rows in ROWS.items():
    g, h, done = 24, 54, []
    for row in rows:
        ims = []
        for label, p in row:
            i = Image.open(p).convert("RGB"); wide = i.width > i.height
            if wide: i = i.crop([round(v*i.width/1280) for v in (240, 60, 1040, 740)])
            elif "main/alerts" in p: i = i.crop((0, 0, i.width, 4620))
            elif "main/" in p: i = i.crop((0, 0, i.width, 1900))
            w = 640 if wide else 390; ims.append((label, i.resize((w, round(i.height*w/i.width)), Image.LANCZOS)))
        r = Image.new("RGB", (sum(i.width+g for _, i in ims)+g, max(i.height for _, i in ims)+h+g), (110, 114, 122)); d = ImageDraw.Draw(r); x = g
        for label, i in ims: d.text((x, 12), label, fill="white", font=font); r.paste(i, (x, h)); x += i.width+g
        done.append(r)
    s = Image.new("RGB", (max(r.width for r in done), sum(r.height for r in done)), (110, 114, 122)); y = 0
    for r in done: s.paste(r, (0, y)); y += r.height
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
