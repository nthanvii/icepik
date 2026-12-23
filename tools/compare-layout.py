# Where the prototype's layout differs from main's, from two runs of capture-layout.mjs --compare (both against the old baseline).
#   compare-layout.py <main's log> <prototype's log>…   prints the lines only one of them has, by state
import re, sys, collections
def read(p):
    d = {}
    for l in open(p):
        m = re.match(r"  (\d+x\d+) (light|dark) (\S+) ([^:]+): (.*)", l)
        if m: d[(m[1], m[2], m[3], m[4])] = m[5].strip()
    return d
m, p = read(sys.argv[1]), read(sys.argv[2]); by = collections.OrderedDict()
for k in list(m) + [k for k in p if k not in m]:
    a, b = m.get(k, "as the baseline"), p.get(k, "as the baseline")
    if a != b and not k[3].startswith("panel-tab"): by.setdefault((k[2], k[3], a, b), []).append(k[1])
for (st, el, a, b), th in by.items(): print(f"{st:20} {el:18} main: {a:46} prototype: {b}  [{','.join(sorted(set(th)))}]")
print(len(by), "differences")
