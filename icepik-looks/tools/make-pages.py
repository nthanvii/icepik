# Writes README.md and one page per look from looks/looks.json, the sheets,
# the single screenshots and the GIFs.   python3 make-pages.py
# looks.json: { "1": { "name", "branch", "idea", "nav", "glass", "type", "signature",
#   "weak", "preview" (link or a sentence), "moments": [8 lines], "rounds": [lines],
#   "palette": {"dark": [["#..","what"]], "light": [...]}, "gifs": {"tabs": "caption"} } }
import glob, json, os
R = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
looks = json.load(open(f"{R}/looks/looks.json"))
SCREENS = [("home", "Home"), ("reports", "Reports list"), ("alert", "Alert card"), ("report", "Report form"),
           ("settings", "Settings"), ("login", "Log in"), ("theme", "Theme step of the setup")]
slug = lambda n: f"{n}-{looks[n]['name'].lower()}"
fixes = open(f"{R}/fixes.md").read()
count = lambda n: sum(1 for l in fixes.split("\n") if l.startswith(f"### {n}."))

o = ["# ICEPik: four new looks", "",
     "Pick one by number. You can mix them too, such as one look's layout with another's icons.", "",
     "| Look | The idea | Try it |", "| --- | --- | --- |"]
for n, l in looks.items():
    p = l["preview"]
    o.append(f"| [**{n}. {l['name']}**](looks/{slug(n)}.md) | {l['idea']} | {f'[Preview]({p})' if p.startswith('http') else p} |")
o += ["", "Each look's page has its GIFs, its single screenshots and its details.", "",
      "- [Text fixes that need your approval](fixes.md)",
      "- [icons.html](icons.html): the four icon sets, live. GitHub shows its code only, so download it, or use the link in the report.",
      "- [Checklists, ideas and decisions](progress.md)", "",
      "The map in the pictures is made up, because real map tiles aren't allowed in tests. It has very light and very dark patches on purpose, to test the glass.", ""]
for key, title in SCREENS:
    o += [f"## {title}", "", "Phone, dark and light:", "",
          f'<img src="sheets/{key}-phone-dark.webp" width="49%" alt="{title} on a phone in dark mode, all four looks"> <img src="sheets/{key}-phone-light.webp" width="49%" alt="{title} on a phone in light mode, all four looks">', "",
          "<details><summary>Desktop, dark and light</summary>", "",
          f'<img src="sheets/{key}-desktop-dark.webp" alt="{title} on a desktop in dark mode, all four looks">', "",
          f'<img src="sheets/{key}-desktop-light.webp" alt="{title} on a desktop in light mode, all four looks">', "", "</details>", ""]
open(f"{R}/README.md", "w").write("\n".join(o))

for n, l in looks.items():
    s = slug(n)
    p = l["preview"]
    g = lambda pat: sorted(glob.glob(f"{R}/gifs/{s}/{pat}"))
    o = [f"# {n}. {l['name']}", "", l["idea"], "", "[Back to all four](../README.md)", "",
         f"Preview: {f'[open it on your phone]({p})' if p.startswith('http') else p}", "",
         f"Branch: `{l['branch']}`. Text fixes that need your approval: {count(n)}, in [fixes.md](../fixes.md).", "",
         f"- **Navigation:** {l['nav']}", f"- **Glass:** {l['glass']}", f"- **Typefaces:** {l['type']}",
         f"- **The detail nobody expects:** {l['signature']}", f"- **Weakest point:** {l['weak']}", "", "## In use", ""]
    for part, caption in l["gifs"].items():
        o += [f"{caption}", "", f'<img src="../gifs/{s}/in-app-{part}.gif" width="320" alt="{caption}">', ""]
    o += ["## The eight small moments", ""] + [f"- {m}" for m in l["moments"]] + ["", "## Icons", "", "From outline to filled and back, first at real speed, then slowly.", ""]
    o += [f'<img src="../gifs/{s}/{os.path.basename(f)}" width="480" alt="Icons, part {i + 1}">\n' for i, f in enumerate(g("icons-[0-9]*.gif"))]
    o += ["<details><summary>With reduced motion</summary>", "", "The same icons fade in place, and nothing moves.", ""]
    o += [f'<img src="../gifs/{s}/{os.path.basename(f)}" width="480" alt="Icons with reduced motion, part {i + 1}">\n' for i, f in enumerate(g("icons-calm-*.gif"))]
    o += ["</details>", "", "## Screens", ""]
    for key, title in SCREENS:
        d = f"../screens/{s}/{key}"
        o += [f"<details><summary>{title}</summary>", "",
              f'<img src="{d}-phone-dark.webp" width="48%" alt="{title}, phone, dark"> <img src="{d}-phone-light.webp" width="48%" alt="{title}, phone, light">', "",
              f'<img src="{d}-desktop-dark.webp" alt="{title}, desktop, dark">', "", f'<img src="{d}-desktop-light.webp" alt="{title}, desktop, light">', "", "</details>", ""]
    o += ["## Colours", ""]
    for mode in ("dark", "light"):
        o += [f"{mode.capitalize()}: " + ", ".join(f"{what} `{c}`" for c, what in l["palette"][mode]), ""]
    o += ["## What got better on the way", ""] + [f"- {r}" for r in l["rounds"]] + [""]
    open(f"{R}/looks/{s}.md", "w").write("\n".join(o))
print("README.md and", len(looks), "pages")
