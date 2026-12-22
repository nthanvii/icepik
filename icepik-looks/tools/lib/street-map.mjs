// A made-up street map, light and dark, for pictures of the looks. Nothing
// here comes from CARTO or OpenStreetMap: the streets, names and river are
// invented. Zoomed far out it draws the outline of the places ICEPik covers
// (the repo's own lib/service-area.json).
//
//   const map = streetMap(repoFolder);
//   await useStreetMap(page, map);   makes WebGL2 unavailable, so the app asks
//                                    for plain map pictures, and answers them
//
// The light map has a few almost-black areas and the dark map a few
// almost-white ones, so glass can be judged over the worst that can pass.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { STAND_IN_TILE } from "./stand-in.mjs";

const CENTER = { lat: 39.9526, lng: -75.1652 };
const world = (lat, lng, z) => {
  const s = 256 * 2 ** z;
  const sin = Math.sin((lat * Math.PI) / 180);
  return [((lng + 180) / 360) * s, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s];
};
const BASE = 15; // one unit is one pixel at zoom 15, measured from CENTER
const [CX, CY] = world(CENTER.lat, CENTER.lng, BASE);

const THEMES = {
  light: { land: "#fafaf8", water: "#d3dbde", park: "#e6ede2", block: "#f1f1ee", building: "#eaeae6", minor: "#ffffff", minorEdge: "#e3e3df", major: "#ffffff", majorEdge: "#d2d2cd", highway: "#f4ecdc", highwayEdge: "#cfc4ae", rail: "#c9c9c4", worst: "#17191c", worst2: "#26292e", label: "#5b6066", place: "#3b4046", waterLabel: "#6b8590", halo: "#fafaf8" },
  // The labels are dim, as CARTO's are: the app lightens them (.map-labels).
  dark: { land: "#0e0e0f", water: "#26303a", park: "#131a15", block: "#131315", building: "#19191b", minor: "#242427", minorEdge: "#0a0a0b", major: "#303035", majorEdge: "#0a0a0b", highway: "#3d3a33", highwayEdge: "#0a0a0b", rail: "#2b2b2e", worst: "#f4f4f1", worst2: "#dfe1e0", label: "#4d4f53", place: "#5c5e62", waterLabel: "#3d4e5a", halo: "#0a0a0b" },
};

// Repeatable random numbers.
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ANGLE = (-9 * Math.PI) / 180;
const turn = (x, y) => [x * Math.cos(ANGLE) - y * Math.sin(ANGLE), x * Math.sin(ANGLE) + y * Math.cos(ANGLE)];
const path = (points, closed) => `M${points.map((p) => p.map((v) => Math.round(v * 10) / 10).join(" ")).join("L")}${closed ? "Z" : ""}`;
// A smooth line through points.
const smooth = (points) => {
  let d = `M${points[0].join(" ")}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [points[i - 1] ?? points[i], points[i], points[i + 1], points[i + 2] ?? points[i + 1]];
    const c = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k].map((v) => Math.round(v * 10) / 10);
    d += `C${c(p1, [p2[0] - p0[0], p2[1] - p0[1]], 1 / 6).join(" ")} ${c(p2, [p3[0] - p1[0], p3[1] - p1[1]], -1 / 6).join(" ")} ${p2.join(" ")}`;
  }
  return d;
};

const REACH = 5200; // how far the made-up city goes, each way
const STEP = 62; // between two streets
const MINOR_NAMES = ["Alder", "Birch", "Cedar", "Dogwood", "Elm", "Fern", "Grove", "Hazel", "Iris", "Juniper", "Laurel", "Maple", "Oak", "Pine", "Quince", "Rowan", "Spruce", "Tulip", "Vine", "Willow"];
const AREAS = [["Old Harbor", 330, 250], ["Millbrook", -560, -420], ["North Quarter", 120, -760], ["Garden Hill", -760, 380], ["Southfield", 40, 900], ["Canal Side", 620, -330], ["Westgate", -1300, -60], ["Lowtown", -420, 1240], ["Upper Mills", 480, -1380]];

function city() {
  const rnd = random(20261222);
  const minor = [];
  const major = [];
  const streets = [];
  const n = Math.ceil(REACH / STEP);
  for (let i = -n; i <= n; i++) {
    const at = i * STEP + (rnd() - 0.5) * 10;
    for (const across of [true, false]) {
      const big = i % 7 === (across ? 1 : 3);
      const a = across ? turn(-REACH, at) : turn(at, -REACH);
      const b = across ? turn(REACH, at) : turn(at, REACH);
      if (big) {
        major.push(path([a, b]));
        streets.push({ d: path([a, b]), name: `${MINOR_NAMES[(((i * 3) % 20) + 20) % 20]} ${across ? "Avenue" : "Street"}`, big });
      } else {
        // Gaps, so the grid isn't perfect.
        let from = -REACH;
        while (from < REACH) {
          const to = Math.min(REACH, from + STEP * (6 + Math.floor(rnd() * 16)));
          const p = across ? turn(from, at) : turn(at, from);
          const q = across ? turn(to, at) : turn(at, to);
          minor.push(path([p, q]));
          from = to + (rnd() < 0.35 ? STEP : 0);
        }
        if (i % 3 === 0) streets.push({ d: path([a, b]), name: `${MINOR_NAMES[((i % 20) + 20) % 20]} St`, big });
      }
    }
  }
  const river = [[1250, -5400], [1120, -3600], [980, -2300], [900, -1350], [760, -620], [800, 60], [1010, 760], [980, 1500], [640, 2300], [420, 3300], [520, 5400]];
  const creek = [[-2100, -5400], [-1750, -3000], [-1420, -1500], [-1120, -520], [-1080, 300], [-880, 900], [-700, 1700], [-200, 2500], [430, 3000]];
  const parks = [];
  for (const [x, y, w, h] of [[-420, -250, 180, 130], [190, 330, 110, 170], [-960, -900, 520, 330], [280, -980, 180, 250], [-250, 560, 240, 120], [-60, -120, 62, 62], [400, 1500, 330, 260], [-1700, 500, 420, 520]]) parks.push(path([turn(x, y), turn(x + w, y), turn(x + w, y + h), turn(x, y + h)], true));
  // The worst that can pass behind the glass: near the search bar, the map
  // buttons and the tab bar of a phone, and in the middle of a desktop.
  const worst = [];
  for (const [x, y, w, h] of [[-190, -372, 124, 54], [124, 62, 56, 118], [-62, 372, 186, 58], [-560, 120, 118, 60], [434, -186, 60, 120], [-1240, -620, 180, 90], [62, -700, 120, 60], [-310, 930, 240, 60]]) worst.push(path([turn(x, y), turn(x + w, y), turn(x + w, y + h), turn(x, y + h)], true));
  const buildings = [];
  for (let i = -26; i < 26; i++)
    for (let j = -26; j < 26; j++) {
      if (rnd() < 0.12) continue;
      const [x, y] = [i * STEP + 9, j * STEP + 9];
      const w = STEP - 18;
      const cut = 12 + rnd() * 18;
      buildings.push(path([turn(x, y), turn(x + cut, y), turn(x + cut, y + w * (0.5 + rnd() * 0.5)), turn(x, y + w * (0.5 + rnd() * 0.5))], true));
      buildings.push(path([turn(x + cut + 4, y + rnd() * 10), turn(x + w, y), turn(x + w, y + w), turn(x + cut + 4, y + w - rnd() * 8)], true));
    }
  const highway = smooth([[-5200, -1650], [-3000, -1200], [-1500, -1080], [-300, -560], [520, -520], [1500, -700], [5200, -900]]);
  const ring = smooth([[-900, -5200], [-820, -2500], [-700, -1000], [-640, 0], [-520, 720], [60, 1330], [700, 1500], [2200, 1400], [5200, 1700]]);
  const avenue = [path([turn(-1800, 1500), turn(900, -1500)]), path([turn(-900, -2200), turn(700, 2200)])];
  return { minor, major, streets, river: smooth(river), riverLine: river, creek: smooth(creek), parks, worst, buildings, highway, ring, avenue };
}

// The covered places' outline, for zooms below 10, in degrees.
function outline(repo) {
  const topo = JSON.parse(readFileSync(join(repo, "lib/service-area.json"), "utf8"));
  const { scale, translate } = topo.transform;
  const arcs = topo.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]);
  });
  const rings = [];
  for (const g of topo.objects.area.geometries)
    for (const polygon of g.type === "MultiPolygon" ? g.arcs : [g.arcs])
      for (const ring of polygon) rings.push(ring.flatMap((i) => (i < 0 ? [...arcs[~i]].reverse() : arcs[i])));
  return rings;
}

export function streetMap(repo) {
  const c = city();
  const land = outline(repo);
  const cache = new Map();
  const farOut = (theme, z) => {
    const key = `${theme}${z}`;
    if (!cache.has(key))
      cache.set(
        key,
        land
          .map((ring) => {
            const points = [];
            let last = null;
            for (const [lng, lat] of ring) {
              const p = world(Math.max(-84, Math.min(84, lat)), lng, z);
              if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.8) continue;
              points.push((last = p));
            }
            return points.length > 3 ? path(points, true) : "";
          })
          .join(""),
      );
    return cache.get(key);
  };

  // One tile as SVG. layer: "all", "nolabels" or "labels".
  return function tile(theme, layer, z, x, y) {
    const t = THEMES[theme];
    const labels = layer !== "nolabels";
    const ground = layer !== "labels";
    if (z < 10) {
      const [vx, vy] = [x * 256, y * 256];
      const lines = [];
      if (ground) lines.push(`<rect x="${vx}" y="${vy}" width="256" height="256" fill="${t.water}"/><path d="${farOut(theme, z)}" fill="${t.land}" stroke="${t.majorEdge}" stroke-width=".7" fill-rule="evenodd"/>`);
      return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="${vx} ${vy} 256 256">${lines.join("")}</svg>`;
    }
    const s = 2 ** (z - BASE);
    const size = 256 / s;
    const [vx, vy] = [x * size - CX, y * size - CY];
    const px = (w) => Math.round((w / s) * 100) / 100;
    const out = [];
    const stroke = (d, color, w, extra = "") => out.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${px(w)}" ${extra}/>`);
    const k = Math.max(0, z - 12);
    if (ground) {
      out.push(`<rect x="${vx}" y="${vy}" width="${size}" height="${size}" fill="${t.land}"/>`);
      out.push(`<path d="${c.parks.join("")}" fill="${t.park}"/>`);
      if (z >= 15) out.push(`<path d="${c.buildings.join("")}" fill="${t.building}"/>`);
      out.push(`<path d="${c.worst.join("")}" fill="${t.worst}"/>`);
      if (z >= 13) {
        const w = [0, 0.8, 1.6, 4, 7, 12, 18, 26, 36][k] ?? 40;
        if (z >= 14) stroke(c.minor.join(""), t.minorEdge, w + 1.6);
        stroke(c.minor.join(""), theme === "light" && z < 14 ? t.minorEdge : t.minor, w);
      }
      const M = [1.4, 2, 3.4, 6.5, 11, 18, 26, 36, 48][k] ?? 50;
      for (const d of [c.major.join(""), c.avenue.join("")]) {
        stroke(d, t.majorEdge, M + 1.8);
        stroke(d, t.major, M);
      }
      out.push(`<path d="${c.river}" fill="none" stroke="${t.water}" stroke-width="430"/><path d="${c.creek}" fill="none" stroke="${t.water}" stroke-width="105"/>`);
      for (const d of [c.ring, c.highway]) {
        stroke(d, t.highwayEdge, M * 1.5 + 2);
        stroke(d, t.highway, M * 1.5);
      }
    }
    if (labels) {
      const font = `font-family="Arial, sans-serif" paint-order="stroke" stroke="${t.halo}" stroke-linejoin="round"`;
      if (z >= 14)
        c.streets.forEach((street, i) => {
          if (!street.big && z < 16) return;
          out.push(`<path id="s${i}" d="${street.d}" fill="none"/>`);
          const every = 520 / s;
          let spots = "";
          for (let at = (i * 173) % every; at < REACH * 2; at += every) spots += `<textPath href="#s${i}" startOffset="${Math.round(at)}">${street.name}</textPath>`;
          // Only the spots near this tile would show; the rest is clipped.
          out.push(`<g ${font} stroke-width="${px(3)}" font-size="${px(street.big ? 11.5 : 10.5)}" fill="${t.label}" dy="3">${spots.replace(/<textPath/g, `<text dy="${px(4)}"><textPath`).replace(/<\/textPath>/g, "</textPath></text>")}</g>`);
        });
      for (const [name, ax, ay] of AREAS) out.push(`<text x="${ax}" y="${ay}" ${font} stroke-width="${px(3.5)}" font-size="${px(z < 13 ? 11 : 13.5)}" font-weight="600" letter-spacing="${px(0.6)}" text-anchor="middle" fill="${t.place}">${name}</text>`);
      out.push(`<path id="river" d="${c.river}" fill="none"/><text ${font} stroke-width="0" font-style="italic" font-size="${px(13)}" fill="${t.waterLabel}" dy="${px(4)}"><textPath href="#river" startOffset="53%">Grand River</textPath></text>`);
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="${vx} ${vy} ${size} ${size}">${out.join("")}</svg>`;
  };
}

// Answers the app's map pictures with the drawing, and nothing else at CARTO.
export async function useStreetMap(context, map) {
  await context.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type === "webgl2" ? null : real.call(this, type, ...rest);
    };
  });
  await context.route("**/*cartocdn.com/**", (route) => {
    const { pathname } = new URL(route.request().url());
    const at = pathname.match(/\/(\d+)\/(\d+)\/(\d+)(@2x)?\.png$/);
    const [theme, layer] = pathname.includes("light_all") ? ["light", "all"] : pathname.includes("dark_nolabels") ? ["dark", "nolabels"] : pathname.includes("dark_only_labels") ? ["dark", "labels"] : [];
    if (at && theme) return route.fulfill({ contentType: "image/svg+xml", body: map(theme, layer, +at[1], +at[2], +at[3]) });
    if (pathname.includes("/vectortiles/") && pathname.endsWith(".mvt"))
      return route.fulfill({ contentType: "application/x-protobuf", headers: { "Access-Control-Allow-Origin": "*" }, body: STAND_IN_TILE });
    return route.abort();
  });
}
