// Checks what sends the alerts against what receives them, in Node: no browser,
// no network, no database.
//
//   - the encryption gives RFC 8291's worked example, byte for byte;
//   - a message of the sender (supabase/functions/push-sightings), decrypted as
//     a phone does, is one that public/sw.js reads, and every message has the
//     same length;
//   - a VAPID token of the sender verifies, and passes its own check;
//   - the page (lib/), the worker (public/sw.js) and the database
//     (database/icepik_schema.sql) do the same sums: distances, how they are
//     written in every language, the squares and the list of push services;
//   - no sighting within the alert distance of a place falls outside the
//     squares that the phone sends for it.
//
//   node scripts/push-check.mjs     needs Node 22.18 or later
//
// The keys, ids and places in it are made up or the RFC's own.
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
import { cli, fail, summary } from "./lib/cli.mjs";

cli({
  name: "scripts/push-check.mjs",
  about: "checks the alerts' sender, the worker and the page against each other, in Node.",
  example: "node scripts/push-check.mjs",
});
if (!nodeModule.registerHooks || !nodeModule.stripTypeScriptTypes) {
  fail("old-node", `Node ${process.version} can't read TypeScript files`, "Use Node 22.18 or later");
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(path.join(root, file), "utf8");
const failed = [];
let checks = 0;
function check(name, ok, detail = "") {
  checks++;
  if (!ok) failed.push(name);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `\n      ${detail}` : ""}`);
}

// The app's own files, as its bundler finds them: "@/lib/geo", "./core".
// lib/units.ts brings React along, and is only asked when no units are given:
// here they always are.
const NO_UNITS = "data:text/javascript,export const currentUnits = () => { throw new Error('units') }";
nodeModule.registerHooks({
  resolve(name, context, next) {
    if (name === "@/lib/units") return next(NO_UNITS, context);
    const local = name.startsWith("@/") ? pathToFileURL(path.join(root, name.slice(2))).href : name;
    if (!/^(\.|file:)/.test(local)) return next(local, context);
    const found = next(/\.\w+$/.test(local) ? local : `${local}.ts`, context);
    return found.url.endsWith(".ts") ? { ...found, format: "module-typescript" } : found;
  },
});
const app = (file) => import(pathToFileURL(path.join(root, file)).href);
const [push, geo, cells, format, core, languages, strings] = await Promise.all(
  [
    "supabase/functions/push-sightings/webpush.ts",
    "lib/geo.ts",
    "lib/push-cells.ts",
    "lib/i18n/format.ts",
    "lib/i18n/core.ts",
    "lib/i18n/languages.ts",
    "lib/alerts/strings.ts",
  ].map(app),
);

// The worker's functions. Its events are never fired here.
const worker = vm.createContext({ self: { addEventListener() {} }, Intl, URL, atob });
vm.runInContext(read("public/sw.js"), worker);

// index.ts starts a server when it loads, so its parts are cut out of its text.
const sender = read("supabase/functions/push-sightings/index.ts");
const cut = (pattern, what) => sender.match(pattern)?.[0] ?? fail("moved", `${what} isn't in push-sightings/index.ts any more`, "Correct the pattern here");
const senderParts = vm.createContext({ TextEncoder });
vm.runInContext(
  nodeModule.stripTypeScriptTypes(
    [cut(/^const PAYLOAD_CHARS = .*$/m, "PAYLOAD_CHARS"), cut(/^const PADDED_BYTES = .*$/m, "PADDED_BYTES"), cut(/^function buildPayload\([\s\S]*?^}$/m, "buildPayload")].join("\n"),
  ) + "\nthis.paddedBytes = PADDED_BYTES;",
  senderParts,
);

// --- The message ----------------------------------------------------------

const { subtle } = globalThis.crypto;
const ECDH = { name: "ECDH", namedCurve: "P-256" };
const bytes = (text) => new TextEncoder().encode(text);
const { fromBase64Url, toBase64Url } = push;

async function keyPair(publicText, privateText) {
  const point = fromBase64Url(publicText);
  const jwk = { kty: "EC", crv: "P-256", x: toBase64Url(point.slice(1, 33)), y: toBase64Url(point.slice(33)), ext: true };
  return {
    publicKey: await subtle.importKey("jwk", jwk, ECDH, true, []),
    privateKey: await subtle.importKey("jwk", { ...jwk, d: privateText }, ECDH, true, ["deriveBits"]),
  };
}

const hkdf = async (salt, ikm, info, length) =>
  new Uint8Array(await subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), length * 8));

// What a phone does with a body (RFC 8291 section 3, RFC 8188 section 2).
async function decrypt(body, phone, auth) {
  const salt = body.slice(0, 16);
  const theirs = body.slice(21, 21 + body[20]);
  const sealed = body.slice(21 + body[20]);
  const own = new Uint8Array(await subtle.exportKey("raw", phone.publicKey));
  const secret = await subtle.deriveBits({ name: "ECDH", public: await subtle.importKey("raw", theirs, ECDH, false, []) }, phone.privateKey, 256);
  const ikm = await hkdf(auth, secret, new Uint8Array([...bytes("WebPush: info\0"), ...own, ...theirs]), 32);
  const key = await subtle.importKey("raw", await hkdf(salt, ikm, bytes("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["decrypt"]);
  const iv = await hkdf(salt, ikm, bytes("Content-Encoding: nonce\0"), 12);
  const record = new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv }, key, sealed));
  let end = record.length - 1;
  while (record[end] === 0) end--;
  if (record[end] !== 2) throw new Error("no delimiter");
  return new TextDecoder().decode(record.slice(0, end));
}

{
  // RFC 8291, section 5 and appendix A.
  const plaintext = bytes("When I grow up, I want to be a watermelon");
  const body = await push.encrypt({
    uaPublic: fromBase64Url("BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"),
    authSecret: fromBase64Url("BTBZMqHH6r4Tts7J_aSIgg"),
    plaintext,
    paddedBytes: plaintext.length + 1,
    salt: fromBase64Url("DGv6ra1nlYgDCS1FRnbzlw"),
    ephemeral: await keyPair("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"),
  });
  check(
    "The encryption gives RFC 8291's worked example",
    toBase64Url(body) ===
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
}
{
  const phone = await subtle.generateKey(ECDH, true, ["deriveBits"]);
  const auth = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const uaPublic = new Uint8Array(await subtle.exportKey("raw", phone.publicKey));
  const lengths = new Set();
  const wrong = [];
  for (const category of ["patrol", "vehicle", "checkpoint", "raid", "other"]) {
    for (const [lat, lng] of [[39.958, -75.158], [21.3, -157.85], [0, 0], [-14.28, 144.746]]) {
      const sighting = { id: "00000000-0000-4000-8000-000000000001", lat, lng, category, at: "2026-12-29T12:00:00.000Z" };
      const body = await push.encrypt({ uaPublic, authSecret: auth, plaintext: Uint8Array.from(senderParts.buildPayload(sighting)), paddedBytes: senderParts.paddedBytes });
      lengths.add(body.length);
      const arrived = await decrypt(body, phone, auth);
      const message = worker.parseMessage({ text: () => arrived });
      if (!message || message.id !== sighting.id || message.lat !== lat || message.lng !== lng || message.cat !== category || message.at !== Date.parse(sighting.at)) wrong.push(category);
    }
  }
  check("The sender's message, encrypted and decrypted, is what the worker reads", !wrong.length, wrong.join());
  check("...and every message has the same length", lengths.size === 1 && lengths.has(push.bodyBytes(senderParts.paddedBytes)), [...lengths].join());
}
{
  const pair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await subtle.exportKey("jwk", pair.privateKey);
  const [origin, subject] = ["https://fcm.googleapis.com", "mailto:nobody@example.com"];
  const { header, expiresAt } = await push.signVapid(jwk, subject, origin);
  const [, unsigned, signature, key] = header.match(/^vapid t=(.+)\.([^.]+), k=(.+)$/);
  const now = Math.floor(Date.now() / 1000);
  check("A VAPID token of the sender verifies with its public key", key === (await push.vapidPublicKey(jwk)) && (await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey, fromBase64Url(signature), bytes(unsigned))));
  const usable = (...args) => push.vapidHeaderUsable(header, ...args);
  check(
    "...and is used for its push service and in its time only",
    usable(origin, subject, key, now) && !usable("https://web.push.apple.com", subject, key, now) && !usable(origin, subject, key, expiresAt - 60),
  );
}

// --- The same sums --------------------------------------------------------

{
  const points = [];
  for (let lat = -88; lat <= 88; lat += 8) for (let lng = -180; lng <= 180; lng += 24) points.push([lat, lng]);
  const other = points.filter(([lat, lng]) => [0, 0.004, 0.3, 40].some((step) => worker.distanceMeters(lat, lng, lat + step / 10, lng + step) !== geo.distanceMeters(lat, lng, lat + step / 10, lng + step)));
  check(`The worker measures a distance as the page does (${points.length * 4} cases)`, !other.length, JSON.stringify(other[0]));
}
{
  let cases = 0;
  const wrong = [];
  const same = [];
  for (const code of Object.keys(languages.LANGUAGES)) {
    const language = core.languageFor(code, JSON.parse(read(`messages/${code}.json`)));
    for (const units of ["mi", "km"]) {
      const texts = strings.serviceWorkerTexts(1, language, units);
      for (let meters = 0; meters <= 30_000; meters += 0.5) {
        cases++;
        const here = format.formatAlertDistance(meters, units, language);
        const there = worker.formatDistance(meters, texts, false);
        if (here !== there) wrong.push(`${code} ${meters} m: ${here}, ${there}`);
      }
      // Just beyond the alert distance: never the same number as the distance.
      for (const miles of cells.ALERT_DISTANCES_MI) {
        const limit = miles * format.METERS_PER_MILE;
        const beyond = worker.formatDistance(limit + 1, texts, true);
        if (beyond === format.formatSetDistance(limit, units, "short", language)) same.push(`${code} ${beyond}`);
      }
    }
  }
  check(`The worker writes a distance as the page does, in every language (${cases} cases)`, !wrong.length, `${wrong.length}: ${wrong.slice(0, 3).join("; ")}`);
  check("...and beyond the alert distance never writes the distance itself", !same.length, same.join());
}
{
  const schema = read("database/icepik_schema.sql");
  const formula = schema.match(/create function public\.push_cell\([\s\S]*?\$\$\s*([\s\S]*?)\$\$/)?.[1].replace(/\s+/g, " ").trim();
  const [, south, latStep, row, west, lngStep] = formula?.match(/^select \(\(round\(p_lat \* 1000\)::bigint \+ (\d+)\) \/ (\d+)\) \* (\d+) \+ \(\(round\(p_lng \* 1000\)::bigint \+ (\d+)\) \/ (\d+)\)$/)?.map(Number) ?? [];
  let cases = 0;
  const wrong = [];
  // In thousandths of a degree, as sightings are rounded.
  for (let lat = -90_000; lat <= 90_000; lat += 997) {
    for (let lng = -180_000; lng <= 180_000; lng += 1009) {
      cases++;
      const there = Math.floor((lat + south) / latStep) * row + Math.floor((lng + west) / lngStep);
      if (cells.cellOf(lat / 1000, lng / 1000) !== there) wrong.push([lat, lng]);
    }
  }
  check(`The database puts a point in the same square as the phone (${cases} points)`, !wrong.length, formula ? JSON.stringify(wrong[0]) : "push_cell isn't as it was");

  const list = (text) => text.match(/\^https:\\?\/\\?\/(\((?:[^()]|\\.)*\))/)?.[1];
  const actions = read("app/actions/push.ts");
  const whole = (text) => text.match(/ENDPOINT =\s*(\/\^https.*\$\/)/)?.[1];
  const inSchema = [...schema.matchAll(/'\^https:\/\/(\([^']*?\))[/$]/g)].map((match) => match[1]);
  check(
    "The page, the sender and the database know the same push services",
    Boolean(whole(sender)) && whole(sender) === whole(actions) && inSchema.length === 2 && inSchema.every((one) => one === list(sender)),
    `${inSchema.length} lists in the schema`,
  );
}
{
  let cases = 0;
  const outside = [];
  const EARTH = 6371000;
  const rad = Math.PI / 180;
  for (let south = 17.6; south <= 71.6; south += 1.8) {
    // The corners of one square: the edge cases of every place in it.
    for (const [up, right] of [[0, 0], [0.019, 0], [0, 0.025], [0.019, 0.025]]) {
      const [lat, lng] = [Math.floor(south * 50) / 50 + up, -26 * 3 + right];
      for (const miles of cells.ALERT_DISTANCES_MI) {
        const radius = miles * format.METERS_PER_MILE;
        const watched = new Set(cells.cellsAround(lat, lng, radius));
        for (let bearing = 0; bearing < 360; bearing += 3) {
          for (const share of [0.5, 0.9, 1]) {
            cases++;
            const angle = (radius * share) / EARTH;
            const there = Math.asin(Math.sin(lat * rad) * Math.cos(angle) + Math.cos(lat * rad) * Math.sin(angle) * Math.cos(bearing * rad));
            const across = Math.atan2(Math.sin(bearing * rad) * Math.sin(angle) * Math.cos(lat * rad), Math.cos(angle) - Math.sin(lat * rad) * Math.sin(there));
            // A sighting's place is rounded, and may then lie just beyond.
            const sighting = [geo.roundCoord(there / rad), geo.roundCoord(lng + across / rad)];
            if (geo.distanceMeters(lat, lng, ...sighting) > radius) continue;
            if (!watched.has(cells.cellOf(...sighting))) outside.push([lat, lng, miles, bearing]);
          }
        }
      }
    }
  }
  check(`Every sighting within the alert distance lies in the squares the phone sends (${cases} cases)`, !outside.length, `${outside.length}, such as ${JSON.stringify(outside[0])}`);
}

summary(["checks", "passed", "failed"], [checks, checks - failed.length, failed.length], failed);
process.exitCode = failed.length ? 1 : 0;
