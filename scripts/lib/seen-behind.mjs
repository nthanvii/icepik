// What is really painted behind a text, an icon or a field on a page:
// pictures of the page without its words and icons, read pixel by pixel. So
// glass, gradients, pseudo-elements and sliding highlights count as people
// see them, which the elements' own background colours don't show.
//
//   const behind = await seenBehind(page, items);
//   items:  [{ rects: [{ x, y, width, height }], colors: [{ r, g, b, a }], around?, ring? }]
//   behind: [{ value, on, over }]   value: the lowest contrast found
//
// The map becomes plain white, then plain black, the blur is left out, and
// the lava lamp takes each of its colours in turn: the worst that can pass
// behind. Of what is on the map only the numbered circles stay: their number
// stands on the circle's own colour. An item's contrast is the best of its
// colours (a fill, or the edge drawn round it) against a pixel; the 2% of
// pixels with the lowest contrast are left out, so a hairline that crosses the
// box doesn't count as its background. With `around`, the pixels just outside
// the box are read, for the edge of a field, and outside its focus ring:
// `ring` is how wide that is.

const BARE = `
  *, *::before, *::after {
    color: transparent !important;
    -webkit-text-fill-color: transparent !important;
    text-shadow: none !important;
    caret-color: transparent !important;
    transition: none !important;
    animation-play-state: paused !important;
  }
  *:not(.lava), *::before, *::after { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
  input::placeholder, textarea::placeholder { color: transparent !important; }
  *::marker { color: transparent !important; }
  svg, svg *, .stat-dot, .lava__blob, .leaflet-map-pane, .leaflet-map-pane * { visibility: hidden !important; }
  .cluster { visibility: visible !important; }
`;

let decoders = new WeakMap();
async function decoderFor(browser) {
  if (!decoders.has(browser)) decoders.set(browser, browser.newContext().then((context) => context.newPage()));
  return decoders.get(browser);
}

export async function seenBehind(page, items) {
  if (!items.length) return [];
  const lamp = await page.evaluate(() => {
    const lava = [...document.querySelectorAll(".lava")].find((el) => el.getClientRects().length);
    if (!lava) return [];
    const strength = parseFloat(getComputedStyle(lava).getPropertyValue("--lava-strength")) || 1;
    const probe = document.createElement("i");
    document.body.append(probe);
    const colors = [0, 1, 2, 3, 4].map((n) => {
      probe.style.color = n ? `color-mix(in srgb, var(--lava-${n}) ${strength * 100}%, var(--lava-base))` : "var(--lava-base)";
      return getComputedStyle(probe).color;
    });
    probe.remove();
    return colors;
  });
  const cases = [
    { over: "white", map: "#fff" },
    { over: "black", map: "#000" },
    ...lamp.slice(1).map((base, i) => ({ over: `lamp ${i + 1}`, map: "#fff", base })),
  ];
  const decoder = await decoderFor(page.context().browser());
  const worst = items.map(() => ({ value: Infinity, on: "", over: "" }));
  const bare = await page.addStyleTag({ content: BARE });
  try {
    for (const { over, map, base } of cases) {
      const style = await page.addStyleTag({
        content: `.leaflet-container, .map-shell, .map { background: ${map} !important; }${base ? `:root:root { --lava-base: ${base} !important; }` : ""}`,
      });
      const shot = await page.screenshot({ animations: "allow", caret: "initial", scale: "css" });
      await style.evaluate((node) => node.remove());
      const found = await decoder.evaluate(readPixels, { png: shot.toString("base64"), items });
      found.forEach((x, i) => x && x.value < worst[i].value && (worst[i] = { ...x, over }));
    }
  } finally {
    await bare.evaluate((node) => node.remove()).catch(() => {});
  }
  return worst;
}

// Runs in a page of its own.
async function readPixels({ png, items }) {
  const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
  const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const read = (x, y, w, h, counts) => {
    const left = Math.max(0, Math.round(x));
    const top = Math.max(0, Math.round(y));
    const right = Math.min(image.width, Math.round(x + w));
    const bottom = Math.min(image.height, Math.round(y + h));
    if (right <= left || bottom <= top) return;
    const { data } = context.getImageData(left, top, right - left, bottom - top);
    for (let i = 0; i < data.length; i += 4) {
      const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  };
  return items.map(({ rects, colors, around, ring = 0 }) => {
    const counts = new Map();
    for (const { x, y, width, height, cut } of rects)
      if (around) {
        // Two pixels wide, two pixels away, along the middle of each side that
        // isn't cut off.
        if (!cut?.top) read(x + width * 0.25, y - 4 - ring, width * 0.5, 2, counts);
        if (!cut?.bottom) read(x + width * 0.25, y + height + 2 + ring, width * 0.5, 2, counts);
        if (!cut?.left) read(x - 4 - ring, y + height * 0.3, 2, height * 0.4, counts);
        if (!cut?.right) read(x + width + 2 + ring, y + height * 0.3, 2, height * 0.4, counts);
      } else read(x, y, width, height, counts);
    const all = [...counts].map(([key, count]) => {
      const [r, g, b] = [(key >> 16) / 255, ((key >> 8) & 255) / 255, (key & 255) / 255];
      const ground = lum(r, g, b);
      const value = Math.max(
        ...colors.map((c) => {
          const front = lum(c.a * c.r + (1 - c.a) * r, c.a * c.g + (1 - c.a) * g, c.a * c.b + (1 - c.a) * b);
          return (Math.max(front, ground) + 0.05) / (Math.min(front, ground) + 0.05);
        }),
      );
      return { value, count, on: `#${key.toString(16).padStart(6, "0")}` };
    });
    if (!all.length) return null;
    all.sort((a, b) => a.value - b.value);
    let skip = all.reduce((n, c) => n + c.count, 0) * 0.02;
    for (const c of all) {
      skip -= c.count;
      if (skip < 0) return { value: c.value, on: c.on };
    }
    return { value: all.at(-1).value, on: all.at(-1).on };
  });
}
