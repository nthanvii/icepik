// Drives the photos on reports in Chromium, against the stand-in, and checks:
//
//   - an anonymous account sees one line saying to save the account, and no
//     button; a saved account newer than an hour sees when it can add them;
//   - an account saved more than an hour ago can add up to 3 photos; a 4th,
//     an 11 MB file and a file that isn't a picture are refused with a
//     message, and what was already in the form stays;
//   - a chosen photo opens large by itself, and closing it ("Next photo",
//     Close, Escape or Back) shows the next new one; a press on it that ends
//     outside doesn't close it, a tap outside does; it opens again from
//     its tile; a tap puts a cover on it, centred on the tap; dragging a
//     corner (or tapping it, then the photo or a spot inside the cover)
//     changes its width and height; focus stays on a tile when its covered
//     copy replaces it; Escape after a click on the photo asks nothing;
//     Undo, the keyboard (Add cover, arrows, Alt+arrows, +, Delete) and
//     Remove this photo work; Escape and Back close only the photo, and focus
//     goes back to its tile; the stored photo has its covered parts black,
//     even when Post is pressed while they are being painted;
//   - no cover is lost when two things end at the same moment (the photos are
//     held back and let go together to force it): a cover painted while
//     another photo gets ready or is removed, or a photo that gets ready
//     while one is open or just as it closes, or the report sent just then;
//   - on a busy phone, the end of a drag just before Done is kept;
//   - covers being drawn stay when another tab changes the account; an
//     account that can't add photos sends none;
//   - a photo that gets ready while the pin is being moved opens large once
//     the form is back, not out of sight;
//   - a double press on Done, which lies over Post, posts nothing, and a double
//     tap on a tile puts no cover on the photo it opens;
//   - while its photos are being sent, the report that live updates bring to
//     the map isn't shown as somebody else's: not in the form's list of
//     sightings nearby, and not as a new sighting near you;
//   - while a report is being posted, or waits for a photo, "Move pin" does
//     nothing; while it is being posted, neither do the search icon and the
//     sightings nearby;
//   - the report posts with its photos; the stored files are JPEGs no larger
//     than 1600 px, with no EXIF, GPS or other metadata segment (the test
//     photo carries a camera model and GPS position);
//   - in the report form, focus stays on Post while a report is sent and when
//     that fails; a count that is no number is refused; the same message is
//     said again; a message about a photo waits until the new photos closed
//     and is then in sight, until a photo is opened again; a card that said "too far" looks again;
//   - the card shows the photos and opens them large; Escape and Back close
//     the photo, not the card, and a second Back closes the card; a notice that
//     came while a photo was open shows when it closes;
//   - a card asks for its photos one after the other: a vote waits for one of
//     them at most, and a card that is closed asks for no more;
//   - a report whose answer got lost isn't posted twice, and when its form is
//     closed, ICEPik says that it may be on the map; a sighting nearby asks
//     before the report is thrown away; a vote that waits for the location
//     isn't sent once its card is gone; a photo whose request got lost is asked
//     for again;
//   - a report whose request breaks off while the phone still counts as online
//     is told so, at every press; only a refusal says "Too many tries";
//   - when the database refuses (an account the browser thinks is old
//     enough but isn't), the report is still posted, no other photo is sent and
//     the notice says the photos weren't added;
//   - once the pin expires a photo can't be loaded, and the hourly cleanup
//     deletes its file.
//
//   node scripts/photo-flows.mjs     against the stand-ins (see below)
//   Options: --url http://127.0.0.1:3000  --only anonymous,new,refused,ready,covers,accounts,twice,presses,live,posting,form,lost,slow,since,card,allowed
//            --shots <dir> (screenshots for a person, at device scale 2)
//   --help lists them; it ends with summary{checks,passed,failed}.
//
// On a build with photos switched off (lib/features.ts) it stops at once
// (exit 2) and says so; NEXT_PUBLIC_FEATURES_FOR_CHECKS=photos turns them on
// for a check.
//
// Stand-in: build the app as in scripts/mock-supabase.mjs, and start it with
// SUPABASE_SECRET_KEY=test-secret-key.
// The test photos are made here, in memory, by the browser: no file is read.
//
// It prints only what passed and failed: never a password, an id or a
// photo. Test usernames start with phtest_.
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { either, guard, settle } from "./lib/app-states.mjs";
import { cli, fail, summary } from "./lib/cli.mjs";
import { liveFeed } from "./lib/live-feed.mjs";
import { opened } from "./lib/opened.mjs";

const args = cli({
  name: "scripts/photo-flows.mjs",
  about: "drives the photos on reports in Chromium, against the stand-in (needs a build with NEXT_PUBLIC_FEATURES_FOR_CHECKS=photos).",
  flags: {
    url: "url:the app (default http://127.0.0.1:3000)",
    only: "a,b:only these flows (anonymous, new, refused, ready, covers, accounts, twice, presses, live, posting, form, lost, slow, since, card, allowed)",
    shots: "dir:screenshots for a person, at device scale 2",
  },
  example: "node scripts/photo-flows.mjs --only allowed",
});

const { chromium } = createRequire(import.meta.url)("playwright");

const url = args.url ?? "http://127.0.0.1:3000";
const shots = args.shots;
const only = args.only?.split(",");
const wants = (name) => !only || only.includes(name);
const MOCK = "http://127.0.0.1:54321";
const MINUTE = 60 * 1000;

const results = [];
const failed = [];
function check(name, ok, detail = "") {
  results.push(ok);
  if (!ok) failed.push(name);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `\n      ${detail}` : ""}`);
  return ok;
}
const firstLine = (error) => String(error?.message ?? error).split("\n")[0];
const newPassword = () => `${randomBytes(9).toString("base64url")} ph test words`;
const newUsername = () => `phtest_${randomBytes(5).toString("hex")}`;

const mock = async (name, { method = "GET", body } = {}) => {
  const response = await fetch(`${MOCK}/__mock/${name}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : method === "POST" ? "{}" : undefined,
  });
  return response.json();
};

// --- Test photos, made in the page ---------------------------------------

// A JPEG with an EXIF segment naming a camera and a GPS position, built from
// a canvas picture by inserting an APP1 segment after SOI.
function exifSegment() {
  const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
  // Little-endian TIFF: IFD0 with Make, Model and a GPS IFD pointer; the GPS
  // IFD with latitude ref only (enough to be a GPS block).
  const tiff = [];
  const u16 = (v) => [v & 255, v >> 8];
  const u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24];
  const make = ascii("PhotoTestCam\0");
  const model = ascii("Model GPS 39.95N\0");
  const ifd0 = 8;
  const ifd0Size = 2 + 3 * 12 + 4;
  const makeAt = ifd0 + ifd0Size;
  const modelAt = makeAt + make.length;
  const gpsAt = modelAt + model.length;
  tiff.push(...ascii("II"), ...u16(42), ...u32(ifd0));
  tiff.push(...u16(3));
  tiff.push(...u16(0x010f), ...u16(2), ...u32(make.length), ...u32(makeAt));
  tiff.push(...u16(0x0110), ...u16(2), ...u32(model.length), ...u32(modelAt));
  tiff.push(...u16(0x8825), ...u16(4), ...u32(1), ...u32(gpsAt));
  tiff.push(...u32(0));
  tiff.push(...make, ...model);
  tiff.push(...u16(1), ...u16(1), ...u16(2), ...u32(2), ...ascii("N\0"), 0, 0, ...u32(0));
  const payload = [...ascii("Exif\0\0"), ...tiff];
  return [0xff, 0xe1, ...u16(payload.length + 2).reverse(), ...payload];
}

async function makePhotos(page) {
  const exif = exifSegment();
  const made = await page.evaluate(async (exif) => {
    async function picture(width, height, type, colours) {
      const canvas = new OffscreenCanvas(width, height);
      const g = canvas.getContext("2d");
      const grad = g.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, colours[0]);
      grad.addColorStop(1, colours[1]);
      g.fillStyle = grad;
      g.fillRect(0, 0, width, height);
      g.fillStyle = "#1b1b1b";
      g.fillRect(width * 0.15, height * 0.2, width * 0.3, height * 0.5);
      return new Uint8Array(await (await canvas.convertToBlob({ type, quality: 0.92 })).arrayBuffer());
    }
    const street = await picture(3000, 2000, "image/jpeg", ["#3a6ea5", "#f2c14e"]);
    const withExif = new Uint8Array(street.length + exif.length);
    withExif.set(street.subarray(0, 2));
    withExif.set(exif, 2);
    withExif.set(street.subarray(2), 2 + exif.length);
    const png = await picture(1200, 900, "image/png", ["#c8503c", "#f0e0d0"]);
    const webp = await picture(800, 1200, "image/webp", ["#3c8c5a", "#d0f0e0"]);
    const blue = await picture(640, 480, "image/jpeg", ["#5a5ac8", "#e0e0ff"]);
    const smallStreet = await picture(1200, 800, "image/jpeg", ["#3a6ea5", "#f2c14e"]);
    const smallExif = new Uint8Array(smallStreet.length + exif.length);
    smallExif.set(smallStreet.subarray(0, 2));
    smallExif.set(exif, 2);
    smallExif.set(smallStreet.subarray(2), 2 + exif.length);
    const wide = await picture(2000, 1000, "image/jpeg", ["#888888", "#999999"]);
    const toText = (bytes) => {
      let text = "";
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(text);
    };
    return {
      exif: toText(withExif),
      png: toText(png),
      webp: toText(webp),
      blue: toText(blue),
      smallExif: toText(smallExif),
      wide: toText(wide),
    };
  }, exif);
  const out = Object.fromEntries(Object.entries(made).map(([name, text]) => [name, Buffer.from(text, "base64")]));
  // A JPEG padded to 11 MB; one padded to 950 KB (over the 900 KB upload
  // limit, under Next's 1 MB body limit); one padded to 2 MB (over both).
  const padded = (bytes) => Buffer.concat([out.blue, Buffer.alloc(bytes - out.blue.length)]);
  out.big = padded(11 * 1024 * 1024);
  out.overLimit = padded(950 * 1000);
  out.twoMb = padded(2 * 1024 * 1024);
  // The start of a HEIC file (an ftyp box with the heic brand): Chromium can't open it.
  out.heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(4), Buffer.from("mif1heic"), Buffer.alloc(64)]);
  return out;
}

const file = (name, mimeType, bytes) => ({ name, mimeType, buffer: Buffer.from(bytes) });

// A request the app sent (a server action), kept to send again by hand with
// other contents: the multipart body is read into its fields, and one field
// can be swapped. Nothing of it is printed.
function keepRequest(request) {
  const type = request.headers()["content-type"] ?? "";
  const boundary = type.match(/boundary=(.+)$/)?.[1];
  const body = request.postDataBuffer();
  if (!boundary || !body) return null;
  const fields = [];
  const marker = Buffer.from(`--${boundary}`);
  let at = body.indexOf(marker);
  while (at > -1) {
    const next = body.indexOf(marker, at + marker.length);
    if (next < 0) break;
    const part = body.subarray(at + marker.length + 2, next - 2);
    const split = part.indexOf("\r\n\r\n");
    const head = part.subarray(0, split).toString();
    const name = head.match(/name="([^"]*)"/)?.[1];
    const filename = head.match(/filename="([^"]*)"/)?.[1];
    const mimeType = head.match(/Content-Type: (\S+)/i)?.[1];
    fields.push({ name, filename, mimeType, data: part.subarray(split + 4) });
    at = next;
  }
  const headers = Object.fromEntries(
    Object.entries(request.headers()).filter(([key]) => !["content-type", "content-length", "cookie"].includes(key)),
  );
  return { url: request.url(), headers, fields };
}

// Sends a kept upload again from a page, with that page's session and the
// browser's own FormData, with another photo, and returns the answer's text.
async function sendUpload(page, kept, photo) {
  const fields = kept.fields.map((field) =>
    field.filename !== undefined
      ? {
          name: field.name,
          filename: photo?.name ?? field.filename,
          type: photo?.mimeType ?? field.mimeType,
          base64: Buffer.from(photo?.buffer ?? field.data).toString("base64"),
        }
      : { name: field.name, value: field.data.toString() },
  );
  const headers = Object.fromEntries(
    Object.entries(kept.headers).filter(([key]) => ["accept", "next-action", "next-router-state-tree"].includes(key)),
  );
  return page.evaluate(
    async ({ url, headers, fields }) => {
      const form = new FormData();
      for (const field of fields) {
        if (field.value !== undefined) form.append(field.name, field.value);
        else {
          const bytes = Uint8Array.from(atob(field.base64), (c) => c.charCodeAt(0));
          form.append(field.name, new File([bytes], field.filename, { type: field.type }));
        }
      }
      const response = await fetch(url, { method: "POST", headers, body: form });
      return `${response.status} ${await response.text()}`;
    },
    { url: kept.url, headers, fields },
  );
}
const refusedWith = (text, code) => text.includes(`"${code}"`) && !text.includes('"ok":true');

// --- Driving the app -------------------------------------------------------

const browser = await chromium.launch();
const pageErrors = [];

async function newPage({ size = "1280x800", clockOffset = 0, position = null, before = null } = {}) {
  const [width, height] = size.split("x").map(Number);
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: shots ? 2 : 1,
    hasTouch: width < 1024,
    isMobile: width < 1024,
    timezoneId: "America/New_York",
    locale: "en-US",
  });
  if (position) {
    await context.grantPermissions(["geolocation"], { origin: url });
    await context.setGeolocation(position);
  }
  await before?.(context);
  await context.addInitScript((location) => {
    localStorage.setItem("icepik.location", location);
    localStorage.setItem("icepik.setup", "done");
  }, position ? "granted" : "denied");
  if (clockOffset) {
    // This browser's clock runs ahead; the server's doesn't.
    await context.addInitScript((offset) => {
      const RealDate = Date;
      const shifted = class extends RealDate {
        constructor(...args) {
          super(...(args.length ? args : [RealDate.now() + offset]));
        }
        static now() {
          return RealDate.now() + offset;
        }
      };
      globalThis.Date = shifted;
    }, clockOffset);
  }
  const page = await context.newPage();
  await guard(page);
  page.on("pageerror", (error) => pageErrors.push(firstLine(error)));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".consent-text");
  await page.waitForFunction(
    () => {
      const box = document.querySelector(".consent-text");
      box.scrollTop = 0;
      box.scrollTop = box.scrollHeight;
      return document.querySelector(".consent-agree")?.getAttribute("aria-disabled") === "false";
    },
    null,
    { polling: 250 },
  );
  await page.click(".consent-agree");
  await page.waitForSelector(".pin-icon, .cluster-icon", { state: "attached", timeout: 60000 });
  await page.waitForFunction(() => !document.querySelector(".starter"), null, { timeout: 60000 });
  return page;
}

async function shot(page, name) {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await settle(page);
  await page.screenshot({ path: join(shots, `${name}.png`) });
}

async function openSettings(page) {
  const rail = await page.locator(".rail-settings").isVisible();
  await page.click(rail ? ".rail-settings" : ".panel-settings");
  await page.click('#profile-menu [data-tab="account"]');
  await opened(page, ".modal .settings");
}

async function closeModal(page) {
  await page.keyboard.press("Escape");
  await page.waitForSelector(".modal", { state: "detached" });
}

// Focus goes back to the control that opened a dialog a moment after it
// closes. Typing a search before that would lose it: focus would leave the
// search box, which closes the results.
async function focusBack(page) {
  await page.waitForSelector(".modal", { state: "detached" });
  await page.waitForFunction(() => document.activeElement && document.activeElement !== document.body, null, { timeout: 5000 });
}

async function saveAccount(page) {
  await openSettings(page);
  await page.click('[data-opens="save"]');
  await page.waitForSelector(".account-form");
  const password = newPassword();
  const username = newUsername();
  await page.getByLabel(either("Username")).fill(username);
  await page.getByLabel(either("Password")).first().fill(password);
  await page.getByLabel(either("Repeat password")).fill(password);
  await page.click('.account-form button[type="submit"]');
  await page.waitForSelector(".recovery-key");
  await page.check(".check-row input");
  await page.getByRole("button", { name: either("Done", true) }).click();
  await page.waitForSelector(".recovery-key", { state: "detached" });
  if (await page.locator(".modal").count()) await closeModal(page);
  await focusBack(page);
  return { username, password };
}

async function login(page, { username, password }) {
  await openSettings(page);
  await page.click('[data-opens="login"]');
  await page.waitForSelector(".account-form");
  await page.getByLabel(either("Username")).fill(username);
  await page.locator('.account-form input[type="password"]').fill(password);
  await page.waitForSelector('.account-form button[type="submit"]:not([aria-disabled="true"])', { timeout: 60000 });
  await page.press('.account-form input[type="password"]', "Enter");
  await page.waitForSelector(".account-form", { state: "detached" });
  if (await page.locator(".modal").count()) await closeModal(page);
  // Logging in refreshes the page's data; let it finish before moving on.
  await page.waitForLoadState("networkidle").catch(() => {});
  await settle(page);
}

// The report form at Rittenhouse Square, where no sightings are near, as in
// scripts/lib/app-states.mjs, or at City Hall, where there are.
async function openReportForm(page, { nearby = false } = {}) {
  await page.fill(".search input", nearby ? "city hall" : "rittenhouse square");
  await page.press(".search input", "Enter");
  await page.waitForSelector(".search-results button");
  await page.locator(".search-results button").nth(nearby ? 0 : 1).click();
  await settle(page);
  await page.click(".report-button");
  await opened(page, ".modal .report-form");
}

const notice = (page) =>
  page.evaluate(() => [...document.querySelectorAll(".app > p.visually-hidden[role=status]")].at(-1)?.textContent ?? "");
const waitNotice = (page, pattern) =>
  page.waitForFunction(
    (source) => new RegExp(source).test([...document.querySelectorAll(".app > p.visually-hidden[role=status]")].at(-1)?.textContent ?? ""),
    pattern.source,
    { timeout: 30000 },
  );
const previews = (page) => page.locator(".modal .photo-previews li").count();
const pickerError = (page) => page.locator(".modal .photo-section .form-error").textContent().catch(() => "");

// A chosen photo opens large by itself; unless keep, Escape closes it.
const viewer = (page) => page.locator("dialog.photo-viewer[open]");
async function choose(page, files, { keep = false } = {}) {
  await page.setInputFiles('.modal .photo-section input[type="file"]', files);
  await page.waitForFunction(() => !document.querySelector(".modal .photo-section[data-busy]"), null, { timeout: 30000 });
  await page.waitForTimeout(200);
  if (!keep && (await viewer(page).count())) await closeViewer(page);
}
async function closeViewer(page) {
  await page.keyboard.press("Escape");
  await page.waitForSelector("dialog.photo-viewer", { state: "detached" });
  await page.waitForFunction(() => !document.querySelector(".modal .photo-section[data-busy]"), null, { timeout: 30000 });
}
// Tap the open photo at (x, y), fractions of its size. Just after it opened, a
// tap is taken for the second half of a double tap on its tile (lookAt()), so
// the first one on each photo waits.
async function tapPhoto(page, x, y) {
  await page.waitForFunction(() => {
    const photo = document.querySelector("dialog.photo-viewer[open]");
    photo.__seen ??= performance.now();
    return performance.now() - photo.__seen > 550;
  });
  const photo = viewer(page).locator(".cover-stage img");
  const box = await photo.boundingBox();
  await photo.click({ position: { x: box.width * x, y: box.height * y } });
}
const coverBoxes = (page) =>
  viewer(page)
    .locator(".photo-cover")
    .evaluateAll((covers) => covers.map((c) => ({ left: c.style.left, top: c.style.top, width: c.style.width, height: c.style.height })));
const percent = (text) => parseFloat(text);
const viewerButton = (page, english) => viewer(page).getByRole("button", { name: either(english, true) });
// The colour at (x, y), fractions of its size, of the card's photo n (from 0).
const cardPixel = (page, n, x, y) =>
  page.locator(".detail-photos img").nth(n).evaluate(async (img, [x, y]) => {
    const picture = new Image();
    picture.src = img.src;
    await picture.decode();
    const canvas = new OffscreenCanvas(picture.naturalWidth, picture.naturalHeight);
    const g = canvas.getContext("2d");
    g.drawImage(picture, 0, 0);
    return [...g.getImageData(Math.floor(x * picture.naturalWidth), Math.floor(y * picture.naturalHeight), 1, 1).data].slice(0, 3);
  }, [x, y]);
const black = (rgb) => rgb.every((c) => c < 24);
// The same for the form's tile n: what would be sent. Null when the tile
// shows a photo that was already let go.
const tilePixel = (page, n, x, y) =>
  page.locator(".modal .photo-tile img").nth(n).evaluate(async (img, [x, y]) => {
    const picture = new Image();
    picture.src = img.src;
    if (!(await picture.decode().then(() => true, () => false))) return null;
    const canvas = new OffscreenCanvas(picture.naturalWidth, picture.naturalHeight);
    const g = canvas.getContext("2d");
    g.drawImage(picture, 0, 0);
    return [...g.getImageData(Math.floor(x * picture.naturalWidth), Math.floor(y * picture.naturalHeight), 1, 1).data].slice(0, 3);
  }, [x, y]);

// Two things that end at the same moment, on purpose: from hold() on, every
// photo that is made (chosen, or covered) is finished but not handed over,
// until window.__photos.release() lets them all go, oldest first. With
// "newest", the newest first.
const canHold = (page) =>
  page.evaluate(() => {
    const real = HTMLCanvasElement.prototype.toBlob;
    const held = [];
    let holding = false;
    HTMLCanvasElement.prototype.toBlob = function (callback, ...rest) {
      real.call(this, (blob) => (holding ? held.push(() => callback(blob)) : callback(blob)), ...rest);
    };
    window.__photos = {
      hold: () => (holding = true),
      held: () => held.length,
      release: (order) => {
        holding = false;
        const all = held.splice(0);
        (order === "newest" ? all.reverse() : all).forEach((go) => go());
      },
    };
  });
const hold = (page) => page.evaluate(() => void window.__photos.hold());
const release = (page) => page.evaluate(() => window.__photos.release());
const held = (page, count) => page.waitForFunction((count) => window.__photos.held() === count, count, { timeout: 30000 });
const idle = (page) => page.waitForFunction(() => !document.querySelector(".modal .photo-section[data-busy]"), null, { timeout: 30000 });
const openTile = async (page, n) => {
  await page.locator(".modal .photo-tile").nth(n).click();
  await viewer(page).locator(".cover-stage img").waitFor();
};
// Just after a photo opened, a press on a button that closes it, on the photo
// or on "Add cover" is taken for the second half of a double press
// (photo-cover.tsx): wait, as a person does.
const lookAt = (page) => page.waitForTimeout(550);
const shows = (page, text) =>
  page.waitForFunction((want) => document.querySelector("dialog.photo-viewer[open] h2")?.textContent === want, text, { timeout: 5000 }).then(() => true, () => false);

// "Post sighting", and on phones the question that comes first. Just after a
// photo closed, a press there is taken for the second half of a double press
// (report-form.tsx), so this waits a moment, as a person does.
async function pressPost(page) {
  await page.waitForSelector("dialog.photo-viewer", { state: "detached" });
  await page.waitForTimeout(550);
  // Looked up before the press: it can close the form at once.
  const phone = !(await page.locator(".report-form > .form-tip").count());
  await page.click(".modal .report-submit");
  if (phone) await page.click(".post-check .primary-button");
}

async function fillAndPost(page, description) {
  await page.locator(".modal .choice").first().click();
  const details = page.locator(".modal .add-details:not(.add-photos)");
  if (await details.count()) await details.click();
  await page.locator(".modal textarea").fill(description);
  await pressPost(page);
}

// Holds an answer or a request back until open().
function gate() {
  let open;
  const opened = new Promise((done) => (open = done));
  return { open, opened };
}

// --- The flows -------------------------------------------------------------

let photos = null;
async function testPhotos() {
  if (!photos) {
    const page = await browser.newPage();
    photos = await makePhotos(page);
    await page.close();
  }
  return photos;
}

// Before anything: the app and the stand-in answer, and this build shows
// photos (the stand-in's Spring Garden Street pin has two; a build with
// photos switched off shows none on its card).
for (const target of [url, `${MOCK}/__mock/photos`]) {
  const up = await fetch(target).then((r) => r.ok, () => false);
  if (!up) {
    await browser.close();
    fail("not-running", `Nothing answers at ${target}`, "Start the app and the stand-in (see the top of this file)");
  }
}
{
  const page = await newPage();
  await page.locator(".report-list .report-row").filter({ hasText: "Spring Garden Street" }).click();
  await page.waitForSelector(".detail-card");
  const shown = await page
    .waitForSelector(".detail-card .detail-photos", { state: "attached", timeout: 5000 })
    .then(() => true, () => false);
  await page.context().close();
  if (!shown) {
    await browser.close();
    fail("photos-off", "This build has photos switched off (lib/features.ts)", "Build with NEXT_PUBLIC_FEATURES_FOR_CHECKS=photos, then run again");
  }
}

if (wants("anonymous")) {
  const page = await newPage();
  await openReportForm(page);
  const text = await page.locator(".modal .photo-locked").textContent();
  check("An anonymous account sees the line about saving the account", text.includes("To add photos, save your account."));
  check("An anonymous account has no photo button or file input", (await page.locator('.modal .add-photos, .modal input[type="file"]').count()) === 0);
  await shot(page, "report-anonymous");
  await page.context().close();

  // On a poor connection: whatever the page asks ICEPik's server for at the
  // start fails.
  let failed = 0;
  const poor = await newPage({
    before: (context) => context.route((address) => address.origin === url && address.pathname === "/", (route) => (route.request().method() === "POST" ? (failed++, route.abort()) : route.fallback())),
  });
  await poor.waitForTimeout(1000);
  await openReportForm(poor);
  await poor.waitForTimeout(500);
  check("The report form knows about photos without asking at the start", failed === 0 && (await poor.locator(".modal .photo-locked").count()) === 1, `${failed} requests`);
  await poor.context().close();
}

if (wants("new")) {
  const page = await newPage();
  await saveAccount(page);
  await openReportForm(page);
  const text = await page.locator(".modal .photo-locked").textContent();
  check("A just-saved account sees when it can add photos", /^You can add photos from \d{1,2}:\d{2}/.test(text.trim()), text);
  check("A just-saved account has no photo button", (await page.locator(".modal .add-photos").count()) === 0);
  await shot(page, "report-wait");
  await page.context().close();
}

if (wants("refused")) {
  // The browser's clock is two hours ahead, so the form offers photos to
  // a just-saved account; the database refuses them. The report posts.
  const page = await newPage({ clockOffset: 2 * 60 * MINUTE });
  await saveAccount(page);
  await openReportForm(page);
  const { blue, png } = await testPhotos();
  await choose(page, [file("blue.jpg", "image/jpeg", blue)]);
  await choose(page, [file("two.png", "image/png", png)]);
  check("A browser with a wrong clock offers photos", (await previews(page)) === 2);
  const before = (await mock("photos")).length;
  const sent = [];
  page.on("request", (request) => request.method() === "POST" && request.postDataBuffer()?.includes('filename="photo.jpg"') && sent.push(1));
  await fillAndPost(page, "Photo check: refused by the database");
  await waitNotice(page, /posted/i);
  check("After a refusal that counts for every photo, no other is sent", sent.length === 1, `${sent.length} sent`);
  check("The database refuses a just-saved account's photo; the report still posts", (await notice(page)).includes("not all its photos could be added"), await notice(page));
  check("Nothing was stored for the refused photo", (await mock("photos")).length === before);
  await page.context().close();
}

if (wants("ready")) {
  // Post pressed at the very moment a photo is ready: the picker is done,
  // but the form hasn't heard yet. The browser ignores a form that is sent
  // again while it handles the first press, so nothing used to happen.
  const page = await newPage();
  const account = await saveAccount(page);
  await mock("age", { method: "POST", body: { username: account.username } });
  await login(page, account);
  await openReportForm(page);
  await canHold(page);
  await page.locator(".modal .choice").first().click();
  await choose(page, [file("blue.jpg", "image/jpeg", (await testPhotos()).blue)]);
  await page.locator(".modal .photo-tile").first().click();
  await viewer(page).locator(".cover-stage img").waitFor();
  await tapPhoto(page, 0.85, 0.15);
  // A real press has to arrive just then (a script's click() is handled
  // differently), so the page is held for a moment while it's on its way.
  const button = await page.locator(".modal .report-submit").boundingBox();
  await page.evaluate(() => {
    const section = document.querySelector(".modal .photo-section");
    let working = false;
    new MutationObserver((_, observer) => {
      if (section.hasAttribute("data-busy")) working = true;
      else if (working) {
        observer.disconnect();
        console.debug("photo-flows: ready");
        const until = performance.now() + 700;
        while (performance.now() < until);
      }
    }).observe(section, { attributes: true, attributeFilter: ["data-busy"] });
  });
  const ready = page.waitForEvent("console", (message) => message.text() === "photo-flows: ready");
  // The photo takes a while: a press sooner than half a second after Done
  // would be ignored.
  await hold(page);
  await lookAt(page);
  await viewerButton(page, "Done").click();
  await held(page, 1);
  await page.waitForTimeout(600);
  await release(page);
  await ready;
  const [x, y] = [button.x + button.width / 2, button.y + button.height / 2];
  await Promise.all([page.mouse.move(x, y), page.mouse.down(), page.mouse.up()]);
  const posted = await waitNotice(page, /posted/i).then(() => true, () => false);
  check("Post pressed at the moment a photo is ready posts the report", posted, await notice(page));
  await page.context().close();
}

if (wants("covers")) {
  // A photo is never sent without the covers drawn on it, whatever ends at
  // the same moment. The covered place is light in the photo itself.
  const page = await newPage();
  const account = await saveAccount(page);
  await mock("age", { method: "POST", body: { username: account.username } });
  await login(page, account);
  await openReportForm(page);
  await canHold(page);
  await page.locator(".modal .choice").first().click();
  const set = await testPhotos();
  const blue = file("blue.jpg", "image/jpeg", set.blue);
  const green = file("green.webp", "image/webp", set.webp);
  const input = '.modal .photo-section input[type="file"]';
  const spot = [0.8, 0.3];
  const coveredTile = async (n) => {
    const pixel = await tilePixel(page, n, ...spot);
    return pixel !== null && black(pixel);
  };
  const emptyForm = async () => {
    while (await previews(page)) {
      await openTile(page, 0);
      await lookAt(page);
      await viewerButton(page, "Remove this photo").click();
      await page.waitForSelector("dialog.photo-viewer", { state: "detached" });
    }
  };

  // Another photo becomes ready while one is open and being covered.
  await choose(page, [blue]);
  check("The place to cover is light before it's covered", !(await coveredTile(0)));
  await hold(page);
  await page.setInputFiles(input, [green]);
  await held(page, 1);
  await openTile(page, 0);
  await tapPhoto(page, ...spot);
  await release(page);
  await page.waitForFunction(() => document.querySelectorAll(".modal .photo-tile").length === 2);
  check("A photo that gets ready doesn't replace the open one, or its covers",
    (await shows(page, "Photo 1 of 2")) && (await coverBoxes(page)).length === 1, await viewer(page).locator("h2").textContent().catch(() => "closed"));
  check("...and Done becomes Next photo", (await viewerButton(page, "Next photo").count()) === 1);
  await lookAt(page);
  await viewer(page).locator(".cover-actions .primary-button").click();
  check("...which shows the new photo large", await shows(page, "Photo 2 of 2"));
  if (await viewer(page).count()) await closeViewer(page);
  await idle(page);
  check("...and the first photo is covered", await coveredTile(0));
  await emptyForm();

  // The open photo is closed at the very moment the other is ready: before
  // it, and just after it.
  for (const when of ["before", "after"]) {
    await choose(page, [blue]);
    await hold(page);
    await page.setInputFiles(input, [green]);
    await held(page, 1);
    await openTile(page, 0);
    await tapPhoto(page, ...spot);
    await lookAt(page);
    await page.evaluate((when) => {
      const done = () => document.querySelector("dialog.photo-viewer[open] .cover-actions .primary-button")?.click();
      if (when === "before") {
        done();
        window.__photos.release();
      } else {
        new MutationObserver((_, observer) => {
          if (document.querySelectorAll(".modal .photo-tile").length < 2) return;
          observer.disconnect();
          done();
        }).observe(document.querySelector(".modal .photo-section"), { childList: true, subtree: true });
        window.__photos.release();
      }
    }, when);
    const seen = await shows(page, "Photo 2 of 2");
    if (await viewer(page).count()) await closeViewer(page);
    await idle(page);
    check(`Done just ${when} another photo is ready: the new one is still shown large, and the first is covered`,
      seen && (await coveredTile(0)), `shown ${seen}, covered ${await coveredTile(0)}`);
    await emptyForm();
  }

  // A cover is painted at the moment another photo is ready.
  for (const order of ["oldest", "newest"]) {
    await choose(page, [blue]);
    await hold(page);
    await page.setInputFiles(input, [green]);
    await held(page, 1);
    await openTile(page, 0);
    await tapPhoto(page, ...spot);
    await lookAt(page);
    await viewerButton(page, "Done").click();
    await held(page, 2);
    await page.evaluate((order) => window.__photos.release(order), order);
    const seen = await shows(page, "Photo 2 of 2");
    if (await viewer(page).count()) await closeViewer(page);
    await idle(page);
    check(`A cover painted just ${order === "oldest" ? "after" : "before"} another photo is ready stays`,
      seen && (await previews(page)) === 2 && (await coveredTile(0)), `shown ${seen}, photos ${await previews(page)}`);
    await emptyForm();
  }

  // Two photos chosen together: the first is covered, and while the cover is
  // painted the second is removed, or "Previous" goes back to the first.
  for (const button of ["Remove this photo", "Previous"]) {
    const name = button === "Previous" ? ".photo-nav-button" : ".cover-quiet";
    // The browser tells of a photo's closing at its next frame. The page is
    // held until that is due, so the cover ends just before it and the tile
    // isn't drawn again in between. On a slow machine that can take longer:
    // then once more, held for longer.
    let inTime = false;
    for (const ms of [100, 250, 500, 1000]) {
      await choose(page, [blue, green], { keep: true });
      await viewer(page).locator(".cover-stage img").waitFor();
      await tapPhoto(page, ...spot);
      await hold(page);
      await lookAt(page);
      await viewerButton(page, "Next photo").click();
      await shows(page, "Photo 2 of 2");
      await held(page, 1);
      await lookAt(page);
      await page.evaluate(([name, ms]) => {
        const tile = () => document.querySelector(".modal .photo-tile img")?.src;
        const before = tile();
        window.__inTime = null;
        document.addEventListener("close", () => (window.__inTime = tile() === before), { capture: true, once: true });
        document.querySelector(`dialog.photo-viewer[open] ${name}`).click();
        const until = performance.now() + ms;
        while (performance.now() < until);
        window.__photos.release();
      }, [name, ms]);
      await page.waitForFunction(() => window.__inTime !== null);
      inTime = await page.evaluate(() => window.__inTime);
      if (inTime) break;
      if (button === "Previous") {
        await shows(page, "Photo 1 of 2");
        await closeViewer(page);
      }
      await idle(page);
      await emptyForm();
    }
    check(`${button}: the photo closes just after the other one is covered (needed for the next check)`, inTime);
    if (!inTime) continue;
    if (button === "Previous") {
      await shows(page, "Photo 1 of 2");
      await viewer(page).locator(".cover-stage img").waitFor();
      check("Previous, just as the photo before it is covered, shows its covers", (await coverBoxes(page)).length === 1);
      await closeViewer(page);
    } else {
      await page.waitForSelector("dialog.photo-viewer", { state: "detached" });
    }
    await idle(page);
    const left = await previews(page);
    check(`${button}, just as the other photo is covered: it stays covered`,
      left === (button === "Previous" ? 2 : 1) && (await coveredTile(0)), `photos ${left}`);
    await emptyForm();
  }

  // "Move pin" hides the form while a photo is being prepared: the photo
  // waits, and opens once the form is back.
  await hold(page);
  await page.setInputFiles(input, [blue]);
  await held(page, 1);
  await page.locator(".modal .spot-row .text-button").click();
  await page.waitForSelector(".pick-banner");
  await release(page);
  await page.waitForTimeout(600);
  const hiddenPhoto = await page.locator("dialog.photo-viewer[open]").count();
  await page.locator(".pick-banner button").first().click({ timeout: 3000 }).catch(() => {});
  // The form takes presses half a second after it came back.
  const returned = await opened(page, ".modal .report-form").then(() => true, () => false);
  check("A photo that gets ready while the pin is being moved doesn't open out of sight; the map still works", hiddenPhoto === 0 && returned, `open ${hiddenPhoto}, back ${returned}`);
  if (!returned) {
    await page.keyboard.press("Escape");
    await page.locator(".pick-banner button").first().click();
    await page.waitForSelector(".modal .report-form");
  }
  check("...and it opens large when the form is back", await shows(page, "Photo 1 of 1"));
  if (await viewer(page).count()) await closeViewer(page);
  await emptyForm();
  // Back to the form with Escape: that key press doesn't close the photo.
  await hold(page);
  await page.setInputFiles(input, [blue]);
  await held(page, 1);
  await page.locator(".modal .spot-row .text-button").click();
  await page.waitForSelector(".pick-banner");
  await release(page);
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  check("...also after Escape, which doesn't close it too", (await viewer(page).count()) === 1 && (await page.locator(".modal .report-form").isVisible()));
  if (await viewer(page).count()) await closeViewer(page);
  check("...until Escape is pressed again, which keeps the form", (await previews(page)) === 1 && (await page.locator(".modal .report-form").isVisible()));
  await emptyForm();

  // By keyboard on "Next" when another photo gets ready: "Next photo" takes
  // its place, and focus goes there. Focus elsewhere stays where it is.
  for (const [from, to] of [["Next", "Next photo"], ["Add cover", "Add cover"]]) {
    await choose(page, [blue]);
    await choose(page, [green]);
    await hold(page);
    await page.setInputFiles(input, [blue]);
    await held(page, 1);
    await openTile(page, 0);
    await viewerButton(page, from).focus();
    await release(page);
    await viewerButton(page, "Next photo").waitFor();
    await settle(page);
    const focusOn = await page.evaluate(() => document.activeElement?.textContent ?? "");
    check(from === to ? "...and focus on another button stays" : "Focus on Next moves to Next photo, which takes its place", focusOn === to, focusOn.slice(0, 40));
    await page.keyboard.press("Escape");
    await shows(page, "Photo 3 of 3");
    await closeViewer(page);
    await emptyForm();
  }

  // The report is sent in the moment between Done and the photo's end. A
  // press then is ignored (below), so the form is sent as its own code does.
  await choose(page, [blue]);
  await openTile(page, 0);
  await tapPhoto(page, ...spot);
  await lookAt(page);
  await page.evaluate(() => {
    document.querySelector("dialog.photo-viewer[open] .cover-actions .primary-button").click();
    document.querySelector(".modal .report-form").requestSubmit();
  });
  await waitNotice(page, /posted/i);
  await page.waitForSelector(".detail-photos .detail-photo img", { timeout: 30000 });
  const sent = await cardPixel(page, 0, ...spot);
  check("A report sent just as a photo closes waits for its covers", black(sent), `${sent}`);
  await page.context().close();
}

if (wants("accounts")) {
  // Another tab logs in to an account that can't add photos, while a photo
  // is open here with a cover on it, and then to the first one again.
  const page = await newPage();
  const account = await saveAccount(page);
  await mock("age", { method: "POST", body: { username: account.username } });
  await login(page, account);
  const other = await newPage();
  const newer = await saveAccount(other);
  await other.context().close();
  const uploads = [];
  page.on("request", (request) => {
    if (request.headers()["next-action"] && (request.headers()["content-type"] ?? "").startsWith("multipart/")) uploads.push(1);
  });
  await openReportForm(page);
  const { blue } = await testPhotos();
  await choose(page, [file("blue.jpg", "image/jpeg", blue)], { keep: true });
  await tapPhoto(page, 0.8, 0.3);
  const tab = await page.context().newPage();
  await guard(tab);
  await tab.goto(url);
  await tab.waitForSelector(".account-button, [data-opens], .search input");
  await settle(tab);
  await login(tab, newer);
  await page.waitForSelector(".modal .photo-locked", { timeout: 15000 });
  check("Another tab logs in to an account without photos: the open photo goes", (await viewer(page).count()) === 0);
  await login(tab, account);
  await viewer(page).locator(".cover-stage img").waitFor({ timeout: 15000 });
  check("...and with the first account again it is back, with the covers drawn on it", (await coverBoxes(page)).length === 1);
  await closeViewer(page);
  const pixel = await tilePixel(page, 0, 0.8, 0.3);
  check("...which are on the photo that is sent", pixel !== null && black(pixel), `${pixel}`);
  await login(tab, newer);
  await page.waitForSelector(".modal .photo-locked", { timeout: 15000 });
  await page.bringToFront();
  await fillAndPost(page, "Photo check: another account");
  await waitNotice(page, /posted/i);
  await page.waitForTimeout(500);
  check("An account that can't add photos sends none, and the notice says so",
    uploads.length === 0 && (await notice(page)).includes("not all its photos could be added"), `sent ${uploads.length}; ${await notice(page)}`);
  await page.context().close();
}

if (wants("twice")) {
  const first = await newPage();
  const account = await saveAccount(first);
  await mock("age", { method: "POST", body: { username: account.username } });
  await first.context().close();
  const set = await testPhotos();

  // A double press on the other buttons that close a photo: the next photo
  // stays open until it's seen, and the report stays when the second press
  // lands on the form's Cancel or Close.
  // On a tablet only the double tap on a tile: there the second tap lands on
  // the photo itself, at the other sizes there or on "Add cover".
  await Promise.all(["1280x800", "390x844", "820x1180"].map(async (size) => {
    const tablet = size === "820x1180";
    const page = await newPage({ size });
    await login(page, account);
    const two = [file("green.webp", "image/webp", set.webp), file("blue.jpg", "image/jpeg", set.blue)];
    const formOpen = async () => (await page.locator(".modal .report-form").count()) === 1;
    const fresh = async (files) => {
      if (!(await formOpen())) await openReportForm(page);
      while (await previews(page)) {
        await openTile(page, 0);
        await lookAt(page);
        await viewerButton(page, "Remove this photo").click();
        await page.waitForSelector("dialog.photo-viewer", { state: "detached" });
      }
      await choose(page, files, { keep: true });
      await settle(page);
      await lookAt(page);
    };
    const twice = async (css) => {
      const box = await viewer(page).locator(css).first().boundingBox();
      const [x, y] = [box.x + box.width * 0.4, box.y + box.height / 2];
      const press = () => (size === "1280x800" ? page.mouse.click(x, y) : page.touchscreen.tap(x, y));
      await press();
      await page.waitForTimeout(120);
      await press();
      await page.waitForTimeout(700);
    };
    for (const [what, css, heading] of [
      ["Next photo", ".cover-actions .primary-button", "Photo 2 of 2"],
      ["Remove this photo", ".cover-actions .cover-quiet", "Photo 1 of 1"],
      ["Close", ".photo-viewer-head .icon-button", "Photo 2 of 2"],
    ]) {
      if (tablet) break;
      await fresh(two);
      await twice(css);
      const now = await viewer(page).locator("h2").textContent({ timeout: 500 }).catch(() => "closed");
      check(`A double press on ${what} leaves the next photo open (${size})`, now === heading, now);
      while (await viewer(page).count()) {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
      }
    }
    for (const [what, css, left] of [["Remove this photo", ".cover-actions .cover-quiet", 0], ["Close", ".photo-viewer-head .icon-button", 1]]) {
      if (tablet) break;
      await fresh([two[0]]);
      await twice(css);
      check(`A double press on ${what} of the last photo keeps the report (${size})`, (await formOpen()) && (await viewer(page).count()) === 0 && (await previews(page)) === left, `form ${await formOpen()}`);
    }
    // A double tap on a tile: the first opens the photo, and the second
    // lands on it or on "Add cover".
    {
      await fresh([two[0]]);
      await closeViewer(page);
      await page.waitForTimeout(550);
      const box = await page.locator(".modal .photo-tile").first().boundingBox();
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      const press = () => (size === "1280x800" ? page.mouse.click(x, y) : page.touchscreen.tap(x, y));
      await page.evaluate(() => document.addEventListener("click", (event) => (window.__hit = [".cover-stage", ".cover-tool"].find((css) => event.target.closest?.(css)) ?? "something else"), true));
      await press();
      await page.waitForTimeout(120);
      await viewer(page).locator(".cover-stage img").waitFor();
      await press();
      await page.waitForTimeout(700);
      const covers = await viewer(page).locator(".photo-cover").count();
      const hit = await page.evaluate(() => window.__hit);
      check(`A double tap on a photo's tile opens it without a cover (${size})`, (await viewer(page).count()) === 1 && covers === 0 && (hit === ".cover-stage" || (!tablet && hit === ".cover-tool")), `${covers} covers, second tap on ${hit}`);
      await page.waitForTimeout(550);
      await viewerButton(page, "Add cover").click();
      check(`...and a moment later a press adds one (${size})`, (await viewer(page).locator(".photo-cover").count()) === covers + 1);
      await closeViewer(page);
    }
    if (size === "1280x800") {
      await fresh(two);
      await viewerButton(page, "Next photo").focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(120);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(700);
      check("Enter pressed twice on Next photo leaves the next photo open", (await viewer(page).count()) === 1);
      if (await viewer(page).count()) await closeViewer(page);
    }
    // A moment later both work.
    for (const button of [".modal-head .icon-button", ".form-actions .secondary-button"]) {
      if (tablet) break;
      await fresh([two[0]]);
      await closeViewer(page);
      await page.waitForTimeout(550);
      await page.locator(`.modal ${button}`).click();
      check(`${button.startsWith(".modal") ? "Close" : "Cancel"} works half a second after a photo closed (${size})`, await page.waitForSelector(".modal .report-form", { state: "detached", timeout: 3000 }).then(() => true, () => false));
    }
    await page.context().close();
  }));
}

if (wants("presses")) {
  const first = await newPage();
  const account = await saveAccount(first);
  await mock("age", { method: "POST", body: { username: account.username } });
  await first.context().close();
  const set = await testPhotos();

  // A double press on Done, which lies over "Post sighting": on a large
  // screen, and on a phone, where the safety tip would open.
  for (const size of ["1280x800", "390x844"]) {
    const page = await newPage({ size });
    await login(page, account);
    await openReportForm(page);
    await page.locator(".modal .choice").first().click();
    await choose(page, [file("green.webp", "image/webp", set.webp)], { keep: true });
    const done = await viewer(page).locator(".cover-actions .primary-button").boundingBox();
    const post = await page.locator(".modal .report-submit").boundingBox();
    const from = Math.max(done.x, post.x);
    const to = Math.min(done.x + done.width, post.x + post.width);
    const top = Math.max(done.y, post.y);
    const bottom = Math.min(done.y + done.height, post.y + post.height);
    const [x, y] = [(from + to) / 2, (top + bottom) / 2];
    await page.evaluate(() => {
      document.addEventListener("close", () => (window.__closed = performance.now()), { capture: true, once: true });
      document.addEventListener("click", (event) => {
        if (event.target.closest?.(".report-submit")) window.__gap ??= Math.round(event.timeStamp - window.__closed);
      }, true);
    });
    const press = () => (size === "1280x800" ? page.mouse.click(x, y) : page.touchscreen.tap(x, y));
    await lookAt(page);
    await press();
    await page.waitForTimeout(120);
    await press();
    await page.waitForTimeout(1200);
    const quiet = (await page.locator(".modal .report-form").count()) === 1 && (await page.locator("dialog.post-check").count()) === 0 && !/posted/i.test(await notice(page));
    check(`A double press on Done posts nothing (${size})`, to > from && bottom > top && quiet, `${to > from && bottom > top ? "" : "the buttons don't overlap; "}form ${await page.locator(".modal .report-form").count()}, second press ${await page.evaluate(() => window.__gap ?? "?")} ms after the photo closed (over 500: the machine was too slow, run it again)`);
    if (quiet) {
      await openTile(page, 0);
      await closeViewer(page);
      await pressPost(page);
      check(`...and Post works half a second after a photo closed (${size})`, await waitNotice(page, /posted/i).then(() => true, () => false));
    }
    await page.context().close();
  }

  // The end of a drag and Done on a busy phone: the browser hands them over
  // one after the other, and tells that the photo closed, before the drag
  // is drawn. Held for longer each time until it comes in that order.
  {
    const page = await newPage();
    await login(page, account);
    await openReportForm(page);
    await choose(page, [file("green.webp", "image/webp", set.webp)], { keep: true });
    await tapPhoto(page, 0.3, 0.3);
    let inTime = false;
    for (const ms of [100, 250, 500, 1000]) {
      const photo = await viewer(page).locator(".cover-stage img").boundingBox();
      const handle = await viewer(page).locator('.cover-handle[data-corner="se"]').boundingBox();
      await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
      await page.mouse.down();
      await page.mouse.move(photo.x + photo.width * 0.6, photo.y + photo.height * 0.6, { steps: 4 });
      await settle(page);
      await lookAt(page);
      await page.evaluate(([x, y, ms]) => {
        const corner = document.querySelector('.cover-handle[data-corner="se"]');
        const width = () => document.querySelector("dialog.photo-viewer .photo-cover")?.style.width;
        const before = width();
        window.__inTime = null;
        document.addEventListener("close", () => (window.__inTime = width() === before), { capture: true, once: true });
        for (const type of ["pointermove", "pointerup"]) {
          corner.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: "mouse", clientX: x, clientY: y }));
        }
        document.querySelector("dialog.photo-viewer[open] .cover-actions .primary-button").click();
        const until = performance.now() + ms;
        while (performance.now() < until);
      }, [photo.x + photo.width * 0.9, photo.y + photo.height * 0.8, ms]);
      await page.mouse.up();
      await page.waitForFunction(() => window.__inTime !== null);
      inTime = await page.evaluate(() => window.__inTime);
      await openTile(page, 0);
      if (inTime) break;
      await viewer(page).locator(".photo-cover").first().click();
    }
    check("Done comes just after a drag, before it is drawn (needed for the next check)", inTime);
    const [kept] = await coverBoxes(page);
    const [right, bottom] = [percent(kept.left) + percent(kept.width), percent(kept.top) + percent(kept.height)];
    check("...and the end of the drag is kept", Math.abs(right - 90) < 1.5 && Math.abs(bottom - 80) < 1.5, `${right.toFixed(1)}% ${bottom.toFixed(1)}%`);
    await page.context().close();
  }

  // A phone and a wide photo: the smallest cover, centred on the tap.
  {
    const page = await newPage({ size: "390x844" });
    await login(page, account);
    await openReportForm(page);
    await choose(page, [file("wide.jpg", "image/jpeg", set.wide)], { keep: true });
    // In CSS px, from the covers' own numbers: a new one grows as it comes,
    // and so does the photo.
    await settle(page);
    const photo = await viewer(page).locator(".cover-stage img").boundingBox();
    const boxes = async () =>
      (await coverBoxes(page)).map((c) => ({
        x: (percent(c.left) / 100) * photo.width,
        y: (percent(c.top) / 100) * photo.height,
        w: (percent(c.width) / 100) * photo.width,
        h: (percent(c.height) / 100) * photo.height,
      }));
    await tapPhoto(page, 0.5, 0.5);
    const [cover] = await boxes();
    const off = [cover.x + cover.w / 2 - photo.width / 2, cover.y + cover.h / 2 - photo.height / 2];
    check("A new cover is centred on the tap, also when it has the smallest size",
      off.every((far) => Math.abs(far) < 1.5) && Math.abs(cover.w - 44) < 0.5 && Math.abs(cover.h - 44) < 0.5,
      `off by ${off.map((far) => far.toFixed(1)).join(" and ")} px, ${cover.w.toFixed(1)}x${cover.h.toFixed(1)}`);
    await tapPhoto(page, 0.97, 0.04);
    const edge = (await boxes())[1];
    check("...and at the photo's edge it stays whole and inside the photo",
      edge.x + edge.w <= photo.width + 0.5 && edge.y >= -0.5 && Math.abs(edge.w - 44) < 0.5 && Math.abs(edge.h - 44) < 0.5, `${edge.w.toFixed(1)}x${edge.h.toFixed(1)}`);
    await page.context().close();
  }
}

if (wants("live")) {
  let feed;
  const page = await newPage({
    position: { latitude: 39.9526, longitude: -75.1652 },
    before: async (context) => (feed = await liveFeed(context)),
  });
  const account = await saveAccount(page);
  await mock("age", { method: "POST", body: { username: account.username } });
  await login(page, account);
  // Every notice about a new sighting nearby.
  await page.evaluate(() => {
    window.__near = [];
    new MutationObserver(() => {
      const text = [...document.querySelectorAll(".app > p.visually-hidden[role=status]")].at(-1)?.textContent ?? "";
      if (text.startsWith("New sighting near you") && !window.__near.includes(text)) window.__near.push(text);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  // The server has the report, but its answer waits, and then the photo does.
  const [answer, photo] = [gate(), gate()];
  await page.route(page.url(), async (route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.fallback();
    if ((request.headers()["content-type"] ?? "").startsWith("multipart/")) {
      await photo.opened;
      return route.fallback();
    }
    // Still under way when the check closes its page: nothing to answer.
    const response = await route.fetch().catch(() => null);
    await answer.opened;
    if (response) await route.fulfill({ response }).catch(() => {});
  });
  await openReportForm(page);
  // Other flows have posted at this spot too.
  const listed = () => page.locator(".modal .nearby-row").count();
  const others = await listed();
  await choose(page, [file("blue.jpg", "image/jpeg", (await testPhotos()).blue)]);
  await fillAndPost(page, "Photo check: live");
  let own;
  for (let i = 0; i < 50 && !own; i++) {
    await page.waitForTimeout(100);
    const rows = await (await fetch(`${MOCK}/rest/v1/sightings`)).json();
    own = rows.find((row) => row.description === "Photo check: live");
  }
  feed.insert(own);
  await page.waitForTimeout(500);
  const early = await listed();
  answer.open();
  await page.waitForTimeout(3000);
  const sending = /Adding photo|Posting/.test(await page.locator(".modal .report-submit").textContent());
  const later = await listed();
  check("While its photo is sent, the form doesn't list your own report as one nearby", sending && early === others && later === others, JSON.stringify({ sending, others, early, later }));
  const near = () => page.evaluate(() => window.__near);
  check("...and no notice says there is a new sighting near you", !(await near()).length, (await near()).join(" | "));
  feed.insert({ ...own, id: "00000000-0000-4000-8000-000000000801", lat: 39.956, lng: -75.163, description: null });
  await page.waitForTimeout(2500);
  check("...but there still is one for somebody else's", (await near()).length === 1, (await near()).join(" | "));
  photo.open();
  await waitNotice(page, /posted/i);
  check("The report then opens as your own, with its photo", (await page.locator(".detail-footer").getByRole("button", { name: "Delete this sighting" }).count()) === 1 && (await notice(page)) === "Sighting posted. Everyone can see it now.", await notice(page));
  await page.context().close();
}

if (wants("posting")) {
  // A report at a searched place, its pin moved, with sightings nearby.
  const page = await newPage();
  const account = await saveAccount(page);
  await mock("age", { method: "POST", body: { username: account.username } });
  await login(page, account);
  await canHold(page);
  const formShown = () => page.locator('.modal-layer[data-kind="report"]:not([hidden]) .report-form').isVisible();
  const move = page.locator(".modal .spot-row .text-button");
  const icon = page.locator(".modal .spot-searched-return");
  const row = page.locator(".modal .nearby-row").first();
  // Pressed where it is, whether it's switched off or not.
  const press = async (button) => {
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(300);
  };
  const off = (button) => button.getAttribute("aria-disabled").then((value) => value === "true");
  // If the form did step aside, it comes back, so the next check can run.
  const formBack = async () => {
    if (await formShown()) return;
    await opened(page, ".pick-banner");
    await page.locator(".pick-banner .secondary-button").click();
  };
  await openReportForm(page, { nearby: true });
  await press(move);
  await opened(page, ".pick-banner");
  await page.locator(".map-shell .leaflet-container").focus();
  await page.keyboard.press("ArrowLeft");
  await settle(page);
  await page.keyboard.press("Enter");
  await page.locator(".pick-banner .primary-button:not([disabled])").click();
  await icon.waitFor();
  await row.waitFor();
  // In its first half second the form takes a press for the second one of a
  // double press (double-press.ts). No person chooses a photo that fast.
  await page.waitForTimeout(600);
  await choose(page, [file("blue.jpg", "image/jpeg", (await testPhotos()).blue)]);

  // "Post sighting" while a cover is being painted: the report waits for it.
  await openTile(page, 0);
  await tapPhoto(page, 0.8, 0.3);
  await hold(page);
  await lookAt(page);
  await viewerButton(page, "Done").click();
  await held(page, 1);
  await page.locator(".modal .choice").first().click();
  await pressPost(page);
  const waits = /Preparing photo/.test(await page.locator(".modal .report-submit").textContent());
  const offWaiting = await off(move);
  await press(move);
  check("While a report waits for a photo, Move pin does nothing", waits && offWaiting && (await formShown()), JSON.stringify({ waits, offWaiting, form: await formShown() }));
  await formBack();

  // The report is on its way, and its answer waits.
  const answer = gate();
  await page.route(page.url(), async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const response = await route.fetch();
    await answer.opened;
    await route.fulfill({ response });
  });
  await release(page);
  await page.waitForFunction(() => /Posting/.test(document.querySelector(".modal .report-submit")?.textContent ?? ""));
  const offPosting = [await off(move), await off(icon), await off(row)];
  await press(move);
  check("While a report is being posted, Move pin does nothing", offPosting[0] && (await formShown()), JSON.stringify({ off: offPosting[0], form: await formShown() }));
  await formBack();
  await press(icon);
  check("...nor does the search icon, so the pin on screen is the one that was sent", offPosting[1] && (await icon.count()) === 1, JSON.stringify({ off: offPosting[1], icon: await icon.count() }));
  await press(row);
  check("...nor do the sightings nearby", offPosting[2] && (await formShown()) && (await page.locator(".detail-card").count()) === 0, JSON.stringify({ off: offPosting[2], form: await formShown() }));
  answer.open();
  await waitNotice(page, /posted/i);
  await page.unrouteAll({ behavior: "wait" });
  check("...and the report opens when it is posted", (await page.locator(".detail-footer").getByRole("button", { name: "Delete this sighting" }).count()) === 1);
  await page.context().close();
}

if (wants("form")) {
  // The report form's messages and focus. No photos needed: an anonymous
  // account.
  const errorText = (page) => page.locator(".modal .report-actions .form-error").textContent({ timeout: 2000 }).catch(() => "");
  const onPost = (page) => page.evaluate(() => document.activeElement?.matches(".report-submit") === true);
  // Every post fails once its gate opens, until let through.
  const failPosts = async (page) => {
    const state = { sent: 0, fail: true, answer: gate() };
    await page.route(page.url(), async (route) => {
      const request = route.request();
      if (request.method() !== "POST" || !/"category"/.test(request.postData() ?? "")) return route.fallback();
      state.sent++;
      await state.answer.opened;
      await (state.fail ? route.abort() : route.fallback()).catch(() => {});
    });
    return state;
  };
  for (const size of ["1280x800", "390x844"]) {
    const page = await newPage({ size });
    const phone = size === "390x844";
    await openReportForm(page);
    const posts = await failPosts(page);

    // The same mistake twice: the message comes again, or nothing tells that
    // the second press did anything.
    await page.evaluate(() => {
      window.__alerts = 0;
      const text = () => document.querySelector(".modal .report-actions [role=alert]")?.textContent;
      new MutationObserver((changes) => {
        if (text() && changes.some((change) => [...change.addedNodes].some((node) => node.parentElement?.closest?.(".report-actions")))) window.__alerts++;
      }).observe(document.querySelector(".modal .report-form"), { childList: true, subtree: true, characterData: true });
    });
    await page.click(".modal .report-submit");
    await page.click(".modal .report-submit");
    await page.waitForTimeout(400);
    const alerts = await page.evaluate(() => window.__alerts);
    check(`Post pressed twice without a kind says so twice (${size})`, alerts === 2 && /Choose what you saw/.test(await errorText(page)), `${alerts} times`);
    await page.locator(".modal .choice").first().click();
    check(`...and the message goes once a kind is chosen (${size})`, (await errorText(page)) === "");

    // Text in a count box that is no number: the browser shows it, and hands
    // over nothing.
    const agents = page.locator('.modal input[type="number"]').first();
    for (const text of ["5-10", "-", "1e"]) {
      await agents.fill("");
      await agents.pressSequentially(text);
      await page.click(".modal .report-submit");
      await page.waitForTimeout(150);
      const asked = await page.locator(".post-check[open]").count();
      check(
        `"${text}" as a count is refused, not sent as "Not sure" (${size})`,
        posts.sent === 0 && !asked && /whole numbers/.test(await errorText(page)) && (await agents.getAttribute("aria-invalid")) === "true",
        JSON.stringify({ sent: posts.sent, asked, text: await errorText(page) }),
      );
      if (asked) await page.keyboard.press("Escape");
      if (posts.sent) {
        posts.answer.open();
        await page.waitForFunction(() => document.querySelector(".report-submit:not([disabled], [aria-disabled])"));
        posts.answer = gate();
        posts.sent = 0;
      }
    }
    await agents.fill("5");
    check(`...and the message goes once it is a number (${size})`, (await errorText(page)) === "" && !(await agents.getAttribute("aria-invalid")));

    // While it is sent, and when that fails, focus stays on the button.
    await page.waitForTimeout(550);
    await page.click(".modal .report-submit");
    if (phone) await page.click(".post-check .primary-button");
    await page.waitForFunction(() => /Posting/.test(document.querySelector(".modal .report-submit")?.textContent ?? ""));
    await page.waitForTimeout(200);
    check(`While a report is posted, focus stays on its button (${size})`, await onPost(page));
    await page.locator(".modal .report-submit").click({ force: true });
    await page.waitForTimeout(200);
    check(`...and a second press sends nothing more (${size})`, posts.sent === 1 && page.url() === `${url}/`, `${posts.sent} sent`);
    posts.answer.open();
    await page.waitForSelector(".modal .report-actions .form-error");
    check(`After a report couldn't be posted, focus is still there (${size})`, await onPost(page));
    if (phone) {
      posts.fail = false;
      await page.click(".modal .report-submit");
      check(`The question before posting isn't asked again for the same report (${size})`, (await page.locator(".post-check[open]").count()) === 0);
    } else {
      posts.fail = false;
      await page.click(".modal .report-submit");
    }
    await waitNotice(page, /posted/i);
    await page.unrouteAll({ behavior: "wait" });

    // On its card: Delete fails, Cancel.
    await page.locator(".detail-footer").getByRole("button", { name: "Delete this sighting" }).click();
    await page.route(page.url(), (route) => (route.request().method() === "POST" ? route.abort() : route.fallback()));
    await page.waitForTimeout(600);
    await page.locator(".detail-footer .danger-button").click();
    await page.waitForSelector(".detail-footer .form-error");
    await page.locator(".detail-footer [data-focus-first]").click();
    await page.waitForTimeout(100);
    check(`Cancel after a failed delete takes its message away (${size})`, (await page.locator(".detail-footer .form-error").count()) === 0);
    await page.unrouteAll({ behavior: "wait" });
    await page.context().close();
  }

  // A card that says one is too far away, on the way there. Once with the
  // location of the map off (only the browser allows it), once with it on.
  for (const dot of [false, true]) {
    const far = { latitude: 39.972, longitude: -75.158 };
    const near = { latitude: 39.958, longitude: -75.158 };
    const page = await newPage(
      dot
        ? { position: far }
        : {
            before: async (context) => {
              await context.grantPermissions(["geolocation"], { origin: url });
              await context.setGeolocation(far);
            },
          },
    );
    await page.locator(".report-list .report-row").filter({ hasText: "Spring Garden Street" }).click();
    await opened(page, ".detail-card");
    const says = (pattern) => page.waitForFunction((source) => new RegExp(source).test(document.querySelector(".detail-card")?.textContent ?? ""), pattern, { timeout: 5000 }).then(() => true, () => false);
    const wasFar = await says("You need to be within");
    await page.context().setGeolocation(near);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    const votes = await page.waitForSelector(".detail-card .vote-up", { timeout: 5000 }).then(() => true, () => false);
    check(`A card that said "too far" offers the vote once one is there and the page is in front again (${dot ? "with" : "without"} the blue dot)`, wasFar && votes, JSON.stringify({ wasFar, votes }));
    await page.context().close();
  }

  // The photo section's messages.
  const { blue, png, webp } = await testPhotos();
  const notes = file("notes.txt", "text/plain", Buffer.from("not an image at all"));
  // All of the message can be seen: inside the window, and nothing over it.
  const inSight = (page) =>
    page.evaluate(() => {
      const element = document.querySelector(".modal .photo-section .form-error");
      if (!element) return "no message";
      const box = element.getBoundingClientRect();
      const points = [box.top + 2, (box.top + box.bottom) / 2, box.bottom - 2];
      const seen = points.filter((y) => element.contains(document.elementFromPoint(box.left + 12, y)) || document.elementFromPoint(box.left + 12, y) === element);
      return seen.length === points.length ? "all" : `${seen.length} of ${points.length} points`;
    });
  let account = null;
  for (const size of ["390x844", "1280x800", "768x1024"]) {
    const page = await newPage({ size, clockOffset: 2 * 60 * MINUTE });
    if (account) await login(page, account);
    else account = await saveAccount(page);
    // "Account saved" would lie over the form for a while.
    await page.locator(".notice button").first().click({ timeout: 3000 }).catch(() => {});
    await openReportForm(page);

    // "Preparing photo…" is said from a part that isn't marked as busy.
    await page.evaluate(() => {
      window.__said = [];
      const line = document.querySelector(".modal .photo-section [role=status]");
      new MutationObserver(() => window.__said.push({ text: line.textContent, busy: Boolean(line.closest("[aria-busy=true]")) })).observe(line, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
    await choose(page, [notes]);
    check(`A refused file's message is all in sight (${size})`, (await inSight(page)) === "all", await inSight(page));

    await choose(page, [file("blue.jpg", "image/jpeg", blue), notes], { keep: true });
    const said = await page.evaluate(() => window.__said);
    check(`"Preparing photo…" isn't said from a part marked as busy (${size})`, said.some((line) => /Preparing/.test(line.text)) && !said.some((line) => line.text && line.busy), JSON.stringify(said));
    await lookAt(page);
    await viewerButton(page, "Remove this photo").click();
    await page.waitForSelector("dialog.photo-viewer", { state: "detached" });
    await page.waitForTimeout(200);
    check(`It is still there after "Remove this photo" (${size})`, /Choose a photo/.test(await pickerError(page)) && (await inSight(page)) === "all", await inSight(page));

    const four = [file("a.jpg", "image/jpeg", blue), file("b.png", "image/png", png), file("c.webp", "image/webp", webp), file("d.jpg", "image/jpeg", blue)];
    await choose(page, four, { keep: true });
    for (let left = 3; left; left--) {
      await lookAt(page);
      await viewerButton(page, left > 1 ? "Next photo" : "Done").click();
    }
    await page.waitForSelector("dialog.photo-viewer", { state: "detached" });
    await page.waitForTimeout(200);
    check(`"Up to 3 photos" is in sight after the last new photo closed (${size})`, /up to 3/i.test(await pickerError(page)) && (await inSight(page)) === "all", await inSight(page));

    // The same words again on the cover screen's status line.
    await page.locator(".modal .photo-tile").first().click();
    await viewer(page).locator(".cover-stage img").waitFor();
    await tapPhoto(page, 0.5, 0.5);
    await page.evaluate(() => {
      window.__lines = 0;
      const line = document.querySelector("dialog.photo-viewer[open] [role=status]");
      new MutationObserver(() => line.textContent && window.__lines++).observe(line, { childList: true, subtree: true, characterData: true });
    });
    await viewer(page).locator(".photo-cover").first().focus();
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("+");
      await page.waitForTimeout(300);
    }
    const lines = await page.evaluate(() => window.__lines);
    check(`Each "bigger" on a cover is said (${size})`, lines === 3, `${lines} of 3`);

    // "Up to 3 photos" was read before this photo was opened.
    await viewerButton(page, "Remove this photo").click();
    await page.waitForSelector("dialog.photo-viewer", { state: "detached" });
    await idle(page);
    const old = await page.locator(".modal .photo-section .form-error").allTextContents();
    check(`"Up to 3 photos" isn't said again after a photo was opened and removed (${size})`, !old.length && (await previews(page)) === 2, old.join(" | "));
    await page.context().close();
  }
}

// The form's waits of 30 and 60 seconds, in 2.5 and 3.
const sooner = (context) =>
  context.addInitScript(() => {
    const real = window.setTimeout;
    window.setTimeout = (run, ms, ...rest) => real(run, ms === 30000 ? 2500 : ms === 60000 ? 3000 : ms, ...rest);
  });

const isReport = (request) => /"category"/.test(request.postData() ?? "");
const wait = (page) => page.locator(".modal .report-actions .form-wait");
const ownPosts = (page) => page.evaluate(() => [...document.querySelectorAll(".report-list .report-row")].filter((row) => row.textContent.includes("Your post")).length);

// A report that hangs and is left, and what comes after it: another account,
// or the same one saved or renewed.
if (wants("since")) {
  // The words of every report the stand-in has.
  const onTheMap = async () => (await (await fetch(`${MOCK}/rest/v1/sightings?select=*`, { headers: { apikey: "test-anon-key" } })).json()).map((row) => row.description);
  // The session as an hour later, and the page looks at it again.
  const renewSession = async (page) => {
    const name = "sb-127-auth-token";
    const kept = (await page.context().cookies(page.url())).find((cookie) => cookie.name === name);
    const session = JSON.parse(Buffer.from(decodeURIComponent(kept.value).replace(/^base64-/, ""), "base64url").toString("utf8"));
    const old = Buffer.from(JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) - 60 })).toString("base64url");
    await page.context().addCookies([{ name, value: `base64-${old}`, url }]);
    await page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
  };
  for (const since of ["another account", "another account, and the answer got lost", "the account saved", "its session renewed"]) {
    // Closed while it hangs. Then a report of the same kind on the same spot:
    // from another account it is a new one, from the same account it is not.
    const other = /another/.test(since);
    const page = await newPage({ before: sooner });
    let account = null;
    if (other) {
      const elsewhere = await newPage();
      account = await saveAccount(elsewhere);
      await elsewhere.context().close();
    }
    const answer = gate();
    let sent = 0;
    await page.route(page.url(), async (route) => {
      if (route.request().method() !== "POST" || !isReport(route.request()) || sent++) return route.fallback();
      const response = await route.fetch().catch(() => null);
      await answer.opened;
      await (response && !/lost/.test(since) ? route.fulfill({ response }) : route.abort()).catch(() => {});
    });
    const write = async (words) => {
      await openReportForm(page);
      await page.waitForTimeout(600);
      await page.locator(".modal .choice").first().click();
      await page.locator(".modal textarea").fill(words);
      await pressPost(page);
    };
    await write("One van");
    await wait(page).waitFor({ timeout: 5000 });
    await page.keyboard.press("Escape");
    await page.waitForSelector(".modal .report-form", { state: "detached" });
    if (other) await login(page, account);
    else if (/saved/.test(since)) await saveAccount(page);
    else {
      // What a renewal tells the page: the same account, a new session.
      // The map isn't loaded again meanwhile: a report that is on it when a
      // form opens is known, and the next one is meant as another.
      await page.route(/\/rest\/v1\/sightings\?/, (route) => (route.request().method() === "GET" ? route.abort() : route.fallback()));
      const renewed = page.waitForResponse((response) => /grant_type=refresh_token/.test(response.url()), { timeout: 10000 });
      await renewSession(page);
      await renewed;
      await page.waitForTimeout(500);
    }
    await write("Two vans");
    if (other) {
      const posted = await waitNotice(page, /^Sighting posted\./).then(() => true, () => false);
      const card = await page.locator(".detail-card").textContent({ timeout: 5000 }).catch(() => "");
      check(`A slow report that was left, and since then ${since}: the next one is sent like any other`, posted && sent === 2 && /Two vans/.test(card) && !/One van/.test(card), `${sent} sent: ${card.slice(0, 200)}`);
      await page.locator(".notice button").click().catch(() => {});
      await page.waitForTimeout(600);
      answer.open();
      await page.waitForTimeout(2500);
      const now = await notice(page);
      const all = await onTheMap();
      check("...and nothing is said about the first", !/posted|added/i.test(now) && all.includes("One van") && all.includes("Two vans") && (await ownPosts(page)) === 1, JSON.stringify({ now, all, own: await ownPosts(page) }));
    } else {
      await wait(page).waitFor({ timeout: 5000 }).catch(() => {});
      await page.unroute(/\/rest\/v1\/sightings\?/);
      answer.open();
      await waitNotice(page, /posted/i).catch(() => {});
      await page.waitForTimeout(1500);
      check(`A slow report that was left, and since then ${since}: the same one again makes no second pin`, sent === 1 && (await ownPosts(page)) === 1, `${sent} sent, ${await ownPosts(page)} own: ${await notice(page)}`);
    }
    await mock("expire", { method: "POST", body: {} });
    await page.unrouteAll({ behavior: "wait" });
    await page.context().close();
  }
}

// A connection that hangs without breaking. The form's 30 seconds, and the 60
// of a photo, pass sooner here.
if (wants("slow")) {
  const holdBack = async (page, isIt) => {
    const state = { sent: 0, answer: gate() };
    await page.route(page.url(), async (route) => {
      const request = route.request();
      if (request.method() !== "POST" || !isIt(request)) return route.fallback();
      state.sent++;
      const response = await route.fetch().catch(() => null);
      await state.answer.opened;
      await (response ? route.fulfill({ response }) : route.abort()).catch(() => {});
    });
    return state;
  };
  const cancel = (page) => page.locator(".modal .report-actions .secondary-button");
  for (const size of ["1280x800", "390x844"]) {
    for (const how of ["waits", "closes"]) {
      const page = await newPage({ size, before: sooner });
      const asked = [];
      page.on("dialog", (dialog) => {
        asked.push(dialog.type());
        return dialog.accept();
      });
      await openReportForm(page);
      const posts = await holdBack(page, isReport);
      await page.locator(".modal .choice").first().click();
      await pressPost(page);
      await page.waitForTimeout(1500);
      check(`${size}: a report that is on its way can't be left at first`, !(await wait(page).count()) && (await cancel(page).isDisabled()));
      const said = await wait(page).waitFor({ timeout: 5000 }).then(() => wait(page).textContent(), () => "");
      check("...after 30 seconds the form says that it may be on the map already", /may already be on the map/.test(said), said);
      if (!said) {
        posts.answer.open();
        await page.context().close();
        continue;
      }
      if (shots) await page.screenshot({ path: join(shots, `slow-${size}.png`) });
      await page.waitForTimeout(600);
      await page.locator(".modal .report-submit").click({ force: true });
      await page.waitForTimeout(300);
      check("...it can't be posted a second time meanwhile", posts.sent === 1 && /Posting/.test(await page.locator(".modal .report-submit").textContent()), `${posts.sent} sent`);
      if (how === "waits") {
        posts.answer.open();
        const posted = await waitNotice(page, /posted/i).then(() => true, () => false);
        check("...and when the answer comes, everything goes on as always", posted && !(await page.locator(".modal .report-form").count()) && (await page.locator(".detail-card").count()) === 1);
      } else {
        if (size === "1280x800") await page.keyboard.press("Escape");
        else await cancel(page).click();
        await page.waitForTimeout(400);
        check("...it can be closed, without a question", !(await page.locator(".modal .report-form").count()) && !asked.length, JSON.stringify(asked));
        posts.answer.open();
        const posted = await waitNotice(page, /posted/i).then(() => true, () => false);
        const cards = await page.locator(".detail-card").count();
        if (size === "390x844") await page.click(".rail-reports");
        await page.waitForTimeout(400);
        check("...an answer that comes after that is said, opens nothing, and the report is the person's own", posted && !cards && (await ownPosts(page)) === 1, JSON.stringify({ posted, cards, own: await ownPosts(page) }));
      }
      await page.context().close();
    }
  }
  for (const then of ["nothing", "the same again", "another kind"]) {
    // Closed, and then it fails: nobody knows whether it is on the map.
    const page = await newPage({ before: sooner, position: { latitude: 39.958, longitude: -75.158 } });
    const answer = gate();
    let sent = 0;
    await page.route(page.url(), async (route) => {
      if (route.request().method() !== "POST" || !isReport(route.request())) return route.fallback();
      if (sent++) return route.fallback();
      await answer.opened;
      await route.abort().catch(() => {});
    });
    await openReportForm(page);
    await page.locator(".modal .choice").first().click();
    await pressPost(page);
    await wait(page).waitFor({ timeout: 5000 });
    await page.keyboard.press("Escape");
    await page.waitForSelector(".modal .report-form", { state: "detached" });
    await page.evaluate(() => {
      window.told = [];
      const read = () => {
        const text = [...document.querySelectorAll(".app > p.visually-hidden[role=status]")].at(-1)?.textContent;
        if (text && text !== window.told.at(-1)) window.told.push(text);
      };
      new MutationObserver(read).observe(document.querySelector(".app"), { subtree: true, childList: true, characterData: true });
    });
    if (then !== "nothing") {
      await openReportForm(page);
      await page.waitForTimeout(600);
      await page.locator(".modal .choice").nth(then === "another kind" ? 1 : 0).click();
      await pressPost(page);
      if (then === "another kind") await page.waitForSelector(".modal .report-form", { state: "detached" });
      else await wait(page).waitFor({ timeout: 5000 });
    }
    answer.open();
    await waitNotice(page, then === "the same again" ? /posted\./i : /may not have been posted/).catch(() => {});
    await page.waitForTimeout(1500);
    const told = (await page.evaluate(() => window.told)).join(" | ");
    const own = await ownPosts(page);
    if (then === "nothing") check("A slow report that was left and then fails: ICEPik says that it may not be on the map", /may not have been posted/.test(told) && own === 0, `${own}: ${told}`);
    if (then === "nothing") {
      await page.evaluate(() => void window.dispatchEvent(new Event("offline")));
      await page.waitForTimeout(4000);
      const now = await notice(page);
      check("...and \"Connection lost\" doesn't take its place", /may not have been posted/.test(now), now);
      await openReportForm(page);
      await page.waitForTimeout(600);
      await page.locator(".modal .choice").first().click();
      await pressPost(page);
      await waitNotice(page, /posted\./).catch(() => {});
      await page.waitForTimeout(1500);
      check("...nor that of one that comes while it waits", /^Sighting posted\./.test(await notice(page)), await notice(page));
      await page.locator(".notice button").click();
      const lost = await waitNotice(page, /^Connection lost/).then(() => true, () => false);
      check("...but is said once no message is left", lost, await notice(page));
    } else if (then === "another kind") check("...also when another one was posted since", /Sighting posted\..*may not have been posted/.test(told) && own === 1, `${own}: ${told}`);
    else check("...but not when it is being posted again already", /Sighting posted\./.test(told) && !/may not/.test(told) && own === 1, `${own}: ${told}`);
    await page.context().close();
  }
  {
    // Closed, and it fails while a photo is open large and the connection goes:
    // both messages are due once the photo closes.
    const page = await newPage({ before: sooner, position: { latitude: 39.958, longitude: -75.158 } });
    const answer = gate();
    await page.route(page.url(), async (route) => {
      if (route.request().method() !== "POST" || !isReport(route.request())) return route.fallback();
      await answer.opened;
      await route.abort().catch(() => {});
    });
    await openReportForm(page);
    await page.locator(".modal .choice").first().click();
    await pressPost(page);
    await wait(page).waitFor({ timeout: 5000 });
    await page.keyboard.press("Escape");
    await page.waitForSelector(".modal .report-form", { state: "detached" });
    // The list has what is in view: that sighting is a little further away.
    await page.waitForTimeout(600);
    await page.click(".search-clear");
    for (let i = 0; i < 3; i++) {
      await page.getByRole("button", { name: either("Zoom out", true) }).click();
      await page.waitForTimeout(700);
    }
    await page.locator(".report-list .report-row").filter({ hasText: "Spring Garden Street" }).click();
    await page.locator(".detail-photo").first().click();
    await viewer(page).waitFor();
    await page.evaluate(() => void window.dispatchEvent(new Event("offline")));
    answer.open();
    await page.waitForTimeout(4000);
    await page.keyboard.press("Escape");
    await viewer(page).waitFor({ state: "detached" });
    await page.waitForTimeout(1000);
    check("When both come while a photo is open, the one about the report shows after it", /may not have been posted/.test(await notice(page)), await notice(page));
    await page.locator(".notice button").click();
    const lost = await waitNotice(page, /^Connection lost/).then(() => true, () => false);
    check("...and the other one once that is closed", lost, await notice(page));
    await page.context().close();
  }
  for (const then of ["the same with other details", "the same without the street", "the same with less in it", "another account"]) {
    // Closed. It arrived, but its answer gets lost.
    const page = await newPage({ before: sooner, position: { latitude: 39.958, longitude: -75.158 } });
    let account = null;
    if (then === "another account") {
      const other = await newPage();
      account = await saveAccount(other);
      await other.context().close();
    }
    const answer = gate();
    let sent = 0;
    let lookups = 0;
    const less = then === "the same with less in it";
    await page.route(page.url(), async (route) => {
      if (route.request().method() !== "POST" || !isReport(route.request()) || sent++) return route.fallback();
      await route.fetch().catch(() => null);
      await answer.opened;
      await route.abort().catch(() => {});
    });
    // The closed form looks for its report first, and hears of it last.
    if (!account && !less)
      await page.route(/\/rest\/v1\/sighting_reporters/, async (route) => {
        if (sent && !lookups++) await page.waitForTimeout(800);
        await route.fallback().catch(() => {});
      });
    await openReportForm(page);
    await page.waitForFunction(() => [...document.querySelectorAll(".modal input[maxlength]")].some((box) => box.value));
    await page.locator(".modal .choice").first().click();
    if (less) {
      await page.locator(".modal textarea").fill("Two vans");
      await page.locator('.modal input[type="number"]').first().fill("3");
    }
    await pressPost(page);
    await wait(page).waitFor({ timeout: 5000 });
    await page.keyboard.press("Escape");
    await page.waitForSelector(".modal .report-form", { state: "detached" });
    if (account) await login(page, account);
    else {
      await openReportForm(page);
      await page.waitForTimeout(600);
      await page.locator(".modal .choice").first().click();
      if (then === "the same with other details") await page.locator(".modal textarea").fill("Three vans");
      if (then === "the same without the street") await page.locator(".modal .report-form input[maxlength]").first().fill("");
      await pressPost(page);
      await wait(page).waitFor({ timeout: 5000 });
      lookups = 0;
    }
    answer.open();
    if (!account) await waitNotice(page, /posted/i).catch(() => {});
    await page.waitForTimeout(account ? 3000 : 1500);
    const now = await notice(page);
    if (account) check("A slow report that was left, and another account since: that one hears nothing about it", !/posted/i.test(now), now);
    else if (less) check("Posted again with nothing but its kind, nothing is called missing", /^Sighting posted\./.test(now) && sent === 1, `${sent} sent: ${now}`);
    else check(`Posted again (${then}), the last press says how it ended`, /without your last changes/.test(now) && sent === 1, `${sent} sent, ${lookups} lookups: ${now}`);
    await page.unrouteAll({ behavior: "wait" });
    await page.context().close();
  }
  {
    // Closed, and the same thing reported again before the first answer.
    const page = await newPage({ before: sooner, position: { latitude: 39.958, longitude: -75.158 } });
    const reportIt = async () => {
      await openReportForm(page);
      await page.waitForTimeout(600);
      await page.locator(".modal .choice").first().click();
      await pressPost(page);
    };
    await openReportForm(page);
    const state = { sent: 0, answer: gate() };
    // On its way: it reaches the server only when the gate opens.
    await page.route(page.url(), async (route) => {
      const request = route.request();
      if (request.method() !== "POST" || !isReport(request)) return route.fallback();
      state.sent++;
      await state.answer.opened;
      await route.fallback().catch(() => {});
    });
    await page.locator(".modal .choice").first().click();
    await pressPost(page);
    await wait(page).waitFor({ timeout: 5000 });
    await page.keyboard.press("Escape");
    await page.waitForSelector(".modal .report-form", { state: "detached" });
    await reportIt();
    const again = await wait(page).waitFor({ timeout: 5000 }).then(() => true, () => false);
    state.answer.open();
    await waitNotice(page, /posted/i).catch(() => {});
    await page.waitForTimeout(1500);
    check("The same report from a new form waits for the first one's answer, and makes no second pin", again && state.sent === 1 && (await ownPosts(page)) === 1 && !(await page.locator(".modal .report-form").count()), JSON.stringify({ again, sent: state.sent, own: await ownPosts(page) }));
    // A later report on the same spot is a new one.
    await page.waitForTimeout(600);
    await reportIt();
    await page.waitForFunction(() => !document.querySelector(".modal .report-form"), null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(500);
    check("...and a report made after that is posted", state.sent === 2 && (await ownPosts(page)) === 2, `${state.sent} sent, ${await ownPosts(page)} own`);
    await page.unrouteAll({ behavior: "wait" });
    await page.context().close();
  }
  {
    const page = await newPage({ before: sooner });
    const account = await saveAccount(page);
    await mock("age", { method: "POST", body: { username: account.username } });
    await login(page, account);
    await openReportForm(page);
    const { blue, red } = await testPhotos();
    await choose(page, [file("one.jpg", "image/jpeg", blue)]);
    await choose(page, [file("two.jpg", "image/jpeg", red ?? blue)]);
    const uploads = await holdBack(page, (request) => /multipart/.test(request.headers()["content-type"] ?? "") && !isReport(request));
    await page.locator(".modal .choice").first().click();
    await pressPost(page);
    const said = await waitNotice(page, /photo/i).then(() => notice(page), () => "");
    check("A photo that gets no answer for 60 seconds counts as not added, and the form closes", /couldn.t be added|not.*added/i.test(said) && !(await page.locator(".modal .report-form").count()), said);
    check("...and no other photo is sent behind it", uploads.sent === 1, `${uploads.sent} sent`);
    await page.evaluate(() => void window.dispatchEvent(new Event("offline")));
    await page.waitForTimeout(4000);
    check("...and \"Connection lost\" doesn't take that message's place", (await notice(page)) === said, await notice(page));
    uploads.answer.open();
    await page.context().close();
  }
  {
    // A new version of the site went live: the server doesn't know this
    // page's actions any more.
    const page = await newPage();
    await openReportForm(page);
    await page.route(page.url(), (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 404, headers: { "x-nextjs-action-not-found": "1", "content-type": "text/plain" }, body: "Server action not found." })
        : route.fallback(),
    );
    await page.locator(".modal .choice").first().click();
    await page.locator(".modal textarea").fill("Two vans");
    await pressPost(page);
    const text = await page.locator(".modal .report-actions .form-error").textContent({ timeout: 5000 }).catch(() => "");
    check("After an update of the site, a report says so instead of \"Too many tries\"", /was updated/.test(text), text);
    check("...and what was typed is still there to copy", (await page.locator(".modal textarea").inputValue()) === "Two vans");
    await page.context().close();
  }
}

if (wants("lost")) {
  // One after the other: a step that never comes fails, and the rest goes on.
  const flow = (run) => run().catch((error) => check("...to its end", false, String(error).split("\n")[0]));
  const typed = "Two vans at the corner";
  const fillIn = async (page) => {
    await page.locator(".modal .choice").nth(1).click();
    const details = page.locator(".modal .add-details:not(.add-photos)");
    if (await details.count()) await details.click();
    await page.locator(".modal textarea").fill(typed);
  };
  // The server does the work, and its answer never comes: a tunnel, a lift.
  // Only the first time for each kind of request.
  const loseAnswers = async (page, isIt) => {
    const state = { sent: 0, lose: true };
    await page.route(page.url(), async (route) => {
      const request = route.request();
      if (request.method() !== "POST" || !isIt(request.postData() ?? "")) return route.fallback();
      state.sent++;
      if (!state.lose) return route.fallback();
      await route.fetch().catch(() => null);
      await route.abort().catch(() => {});
    });
    return state;
  };
  const isReport = (body) => /"category"/.test(body);
  const own = (page) =>
    page.evaluate(
      (text) => [...document.querySelectorAll(".report-list .report-row")].filter((row) => row.textContent.includes(text)).length,
      "Your post",
    );
  for (const size of ["1280x800", "390x844"]) await flow(async () => {
    const page = await newPage({ size, position: { latitude: 39.958, longitude: -75.158 } });
    await openReportForm(page);
    await fillIn(page);
    const answers = await loseAnswers(page, isReport);
    await pressPost(page);
    await page.waitForSelector(".modal .report-actions .form-error");
    answers.lose = false;
    await page.waitForTimeout(550);
    await page.click(".modal .report-submit");
    const said = await waitNotice(page, /posted/i).then(() => true, () => false);
    if (size === "390x844") {
      await page.locator(".detail-card .icon-button").first().click().catch(() => {});
      await page.click(".rail-reports");
    }
    await page.waitForTimeout(500);
    const told = await notice(page);
    check(`A report whose answer got lost is called posted, and nothing else, when nothing was changed (${size})`, /^Sighting posted\./.test(told), told);
    check(`A report whose answer got lost isn't posted twice (${size})`, said && (await own(page)) === 1 && answers.sent === 1, JSON.stringify({ said, own: await own(page), sent: answers.sent }));
    await page.unrouteAll({ behavior: "wait" });
    await page.context().close();
  });
  await flow(async () => {
    // Something is changed before the second press: still the same report.
    const page = await newPage({ position: { latitude: 39.958, longitude: -75.158 } });
    await openReportForm(page);
    await fillIn(page);
    const answers = await loseAnswers(page, isReport);
    await pressPost(page);
    await page.waitForSelector(".modal .report-actions .form-error");
    answers.lose = false;
    await page.locator(".modal .choice").nth(2).click();
    await page.waitForTimeout(550);
    await page.click(".modal .report-submit");
    const said = await waitNotice(page, /posted/i).then(() => true, () => false);
    await page.waitForTimeout(500);
    check("...not with another kind chosen before the second press either", said && (await own(page)) === 1 && answers.sent === 1, JSON.stringify({ said, own: await own(page), sent: answers.sent }));
    check("...and ICEPik says that this change is missing", /without your last changes/.test(await notice(page)), await notice(page));
    await page.unrouteAll({ behavior: "wait" });
    await page.context().close();
  });
  // What counts as a change before the second press, and what doesn't.
  const location = (page) => page.locator(".modal .report-form input[maxlength]").first();
  const street = { contentType: "application/json", body: JSON.stringify({ street: "Market Street", block: null }) };
  const inBox = () => [...document.querySelectorAll(".modal input[maxlength]")].some((box) => box.value === "Market Street");
  const noStreet = { ...street, body: JSON.stringify({ street: null, block: null }) };
  for (const [what, missing, suggested, between] of [
    ["other details", true, street, (page) => page.locator(".modal textarea").fill("Three vans")],
    ["another count", true, street, (page) => page.locator('.modal input[type="number"]').first().fill("3")],
    ["the suggested street taken out", true, street, (page) => location(page).fill("")],
    ["the suggested street typed again", false, street, (page) => location(page).fill("Market Street ")],
    ["a location typed and taken out again", false, noStreet, (page) => location(page).fill("Ma").then(() => location(page).fill(""))],
    ["a street that is suggested only then", false, null, (page, late) => (late.open(), page.waitForFunction(inBox))],
  ]) await flow(async () => {
    const page = await newPage({ position: { latitude: 39.958, longitude: -75.158 } });
    const late = gate();
    await page.route("**/api/reverse**", async (route) => {
      if (!suggested) await late.opened;
      await route.fulfill(suggested ?? street).catch(() => {});
    });
    await openReportForm(page);
    await fillIn(page);
    if (suggested === street) await page.waitForFunction(inBox);
    const answers = await loseAnswers(page, isReport);
    await pressPost(page);
    await page.waitForSelector(".modal .report-actions .form-error");
    answers.lose = false;
    await between(page, late);
    await page.waitForTimeout(550);
    await page.click(".modal .report-submit");
    await waitNotice(page, /posted/i).catch(() => {});
    await page.waitForTimeout(300);
    const told = await notice(page);
    check(`Before the second press, ${what}: ${missing ? "ICEPik says that it is missing" : "nothing is called missing"}`, (missing ? /without your last changes/ : /^Sighting posted\./).test(told) && answers.sent === 1, `${answers.sent} sent: ${told}`);
    await page.unrouteAll({ behavior: "wait" });
    await page.context().close();
  });
  await flow(async () => {
    // The boxes stay open while the report is on its way.
    const page = await newPage({ position: { latitude: 39.958, longitude: -75.158 } });
    const answer = gate();
    await openReportForm(page);
    await fillIn(page);
    await page.route(page.url(), async (route) => {
      if (route.request().method() !== "POST" || !isReport(route.request().postData() ?? "")) return route.fallback();
      const response = await route.fetch();
      await answer.opened;
      await route.fulfill({ response }).catch(() => {});
    });
    await pressPost(page);
    await page.waitForTimeout(600);
    await page.locator(".modal textarea").fill("Three vans");
    answer.open();
    await waitNotice(page, /posted/i).catch(() => {});
    await page.waitForTimeout(300);
    const told = await notice(page);
    check("What is changed while the report is on its way is called missing too", /without your last changes/.test(told) && (await own(page)) === 1, told);
    await page.unrouteAll({ behavior: "wait" });
    await page.context().close();
  });
  for (const how of ["closed before the answer got lost", "cancelled after it"]) await flow(async () => {
    // The report is on the map all the same. One made after that, on the same
    // spot, is a new one: it isn't taken for the lost one.
    const page = await newPage({ position: { latitude: 39.958, longitude: -75.158 }, before: sooner });
    const answer = gate();
    let sent = 0;
    await page.route(page.url(), async (route) => {
      if (route.request().method() !== "POST" || !isReport(route.request().postData() ?? "")) return route.fallback();
      if (sent++) return route.fallback();
      await route.fetch().catch(() => null);
      if (how !== "cancelled after it") await answer.opened;
      await route.abort().catch(() => {});
    });
    page.on("dialog", (dialog) => dialog.accept());
    await openReportForm(page);
    await fillIn(page);
    await pressPost(page);
    if (how === "cancelled after it") await page.waitForSelector(".modal .report-actions .form-error");
    else await page.locator(".modal .report-actions .form-wait").waitFor({ timeout: 5000 });
    await page.keyboard.press("Escape");
    await page.waitForSelector(".modal .report-form", { state: "detached" });
    answer.open();
    // The live updates bring its pin.
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.waitForFunction(() => [...document.querySelectorAll(".report-list .report-row")].some((row) => row.textContent.includes("Your post")), null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(600);
    const first = await own(page);
    await openReportForm(page);
    await fillIn(page);
    await pressPost(page);
    await page.waitForFunction(() => !document.querySelector(".modal .report-form"), null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(500);
    check(`A new report on the same spot is posted, with the first one's form ${how}`, first === 1 && sent === 2 && (await own(page)) === 2, JSON.stringify({ first, sent, own: await own(page) }));
    await page.unrouteAll({ behavior: "wait" });
    await page.context().close();
  });
  await flow(async () => {
    // The first form is cancelled after the lost answer, and its pin comes only
    // while a second form is open: whoever filled that one in hadn't seen it.
    const page = await newPage({ position: { latitude: 39.958, longitude: -75.158 }, before: sooner });
    page.on("dialog", (dialog) => dialog.accept());
    await openReportForm(page);
    await fillIn(page);
    const answers = await loseAnswers(page, isReport);
    await pressPost(page);
    await page.waitForSelector(".modal .report-actions .form-error");
    answers.lose = false;
    await page.waitForTimeout(550);
    await page.keyboard.press("Escape");
    await page.waitForSelector(".modal .report-form", { state: "detached" });
    await openReportForm(page);
    await fillIn(page);
    const early = await own(page);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.waitForFunction(() => [...document.querySelectorAll(".report-list .report-row")].some((row) => row.textContent.includes("Your post")), null, { timeout: 5000 }).catch(() => {});
    const late = await own(page);
    await pressPost(page);
    const said = await waitNotice(page, /posted/i).then(() => true, () => false);
    await page.waitForTimeout(500);
    const seen = { early, late, said, sent: answers.sent, own: await own(page) };
    check("A lost report whose pin comes while a new form is open isn't posted twice", early === 0 && late === 1 && said && answers.sent === 1 && seen.own === 1, JSON.stringify(seen));
    await page.unrouteAll({ behavior: "wait" });
    await page.context().close();
  });
  // The answer got lost, the form shows an error, and the person closes it
  // instead of pressing again. The question says that the report may be on the
  // map, and so does a notice afterwards, unless they went to the report itself.
  for (const [how, size, close] of [
    ["Escape", "1280x800", (page) => page.keyboard.press("Escape")],
    ["Back on a phone", "390x844", (page) => page.evaluate(() => history.back())],
    ["a sighting nearby", "1280x800", (page) => page.locator(".modal .nearby-row").last().click()],
    ["the report itself, nearby", "1280x800", (page) => page.locator(".modal .nearby-row").first().click()],
    ["Cancel", "1280x800", (page) => page.locator(".modal .form-actions .secondary-button").click()],
    ["Close", "390x844", (page) => page.locator(".modal .modal-head .icon-button").click()],
    ["Escape, with a mistake instead", "1280x800", (page) => page.keyboard.press("Escape")],
  ]) await flow(async () => {
    const page = await newPage({ size, position: { latitude: 39.958, longitude: -75.158 } });
    await openReportForm(page, { nearby: /nearby/.test(how) });
    await fillIn(page);
    const mistake = /mistake/.test(how);
    if (mistake) await page.locator('.modal input[type="number"]').first().fill("100");
    else await loseAnswers(page, isReport);
    await pressPost(page);
    await page.waitForSelector(".modal .report-actions .form-error");
    if (/itself/.test(how)) {
      // The live updates bring its pin: the nearest one in the form's list.
      const before = await page.locator(".modal .nearby-row").count();
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await page.waitForFunction((count) => document.querySelectorAll(".modal .nearby-row").length > count, before, { timeout: 5000 });
    }
    const asked = [];
    let yes = false;
    page.on("dialog", (dialog) => {
      asked.push(dialog.message());
      return yes ? dialog.accept() : dialog.dismiss();
    });
    await page.waitForTimeout(550);
    if (!/^C/.test(how)) {
      await close(page);
      await page.waitForTimeout(400);
      const kept = (await page.locator(".modal textarea").inputValue({ timeout: 1000 }).catch(() => "")) === typed;
      const right = mistake ? /won.t be sent/ : /^Close this report\? It may already be on the map\.$/;
      check(`Closed after ${mistake ? "a mistake" : "a lost answer"} (${how}): the question is true, and No keeps the report`, asked.length === 1 && right.test(asked[0]) && kept, JSON.stringify({ asked, kept }));
      yes = true;
    }
    asked.length = 0;
    await close(page);
    await page.waitForSelector(".modal .report-form", { state: "detached" });
    await page.waitForTimeout(600);
    const told = await notice(page);
    const quiet = mistake || /itself/.test(how);
    check(`...and ${quiet ? "nothing is said about it" : "ICEPik says that it may not have been posted"} (${how})`, (quiet ? !/posted/i.test(told) : /may not have been posted/.test(told)) && asked.length === (yes ? 1 : 0), JSON.stringify({ told, asked: asked.length }));
    await page.unrouteAll({ behavior: "wait" });
    await page.context().close();
  });
  await flow(async () => {
    // Without a connection the message comes back at once, at every press.
    const page = await newPage();
    await openReportForm(page);
    await fillIn(page);
    await page.route(page.url(), (route) => (route.request().method() === "POST" ? route.abort() : route.fallback()));
    await page.route(/\/rest\/v1\/sighting/, (route) => route.abort());
    await pressPost(page);
    await page.waitForSelector(".modal .report-actions .form-error");
    await page.waitForTimeout(550);
    const start = Date.now();
    await page.click(".modal .report-submit");
    await page.waitForFunction(() => document.querySelector(".modal .report-submit:not([aria-disabled])"), null, { timeout: 20000 });
    check("The second press without a connection is answered within 2 seconds", Date.now() - start < 2000, `${Date.now() - start} ms`);
    await page.context().close();
  });
  await flow(async () => {
    // A weak signal, or wifi without internet: the phone still counts as
    // online. (Where the checks run it may not, so the page is told so.)
    const online = (context) => context.addInitScript(() => Object.defineProperty(Navigator.prototype, "onLine", { get: () => true }));
    // Starts an answer and breaks off in the middle of it.
    const half = createServer((request, response) => {
      response.writeHead(200, { "content-type": "text/x-component" });
      response.write('0:{"a":"$@1"}\n1:{"ok":tr', () => setTimeout(() => response.destroy(), 100));
    });
    await new Promise((resolve) => half.listen(0, "127.0.0.1", resolve));
    const refuse = (status) => (route) => route.fulfill({ status, contentType: "text/plain; charset=utf-8", body: "Refused" });
    for (const [what, answer, says] of [
      ["A request that breaks off", (route) => route.abort("connectionreset"), /offline/],
      ["An answer that breaks off halfway", (route) => route.continue({ url: `http://127.0.0.1:${half.address().port}/` }), /offline/],
      ["A refusal (429)", refuse(429), /Too many tries/],
      ["A refusal (504)", refuse(504), /Too many tries/],
    ]) {
      const page = await newPage({ before: online });
      await openReportForm(page);
      await fillIn(page);
      let sent = 0;
      await page.route(page.url(), (route) => {
        const request = route.request();
        if (request.method() !== "POST" || !isReport(request.postData() ?? "")) return route.fallback();
        sent++;
        return answer(route);
      });
      await pressPost(page);
      const message = page.locator(".modal .report-actions .form-error");
      const first = await message.textContent({ timeout: 10000 }).catch(() => "");
      check(`${what} while the phone counts as online is called what it is`, says.test(first) && sent === 1 && (await page.evaluate(() => navigator.onLine)), `${sent} sent: ${first}`);
      if (says.test("offline")) {
        // Nor can it be found out now whether the report arrived.
        await page.route(/\/rest\/v1\/sighting/, (route) => route.abort());
        await page.waitForTimeout(550);
        await page.click(".modal .report-submit");
        await page.waitForFunction(() => document.querySelector(".modal .report-submit:not([aria-disabled])"), null, { timeout: 20000 });
        const second = await message.textContent({ timeout: 5000 }).catch(() => "");
        check("...and the second press says the same", says.test(second) && sent === 1, `${sent} sent: ${second}`);
      }
      await page.unrouteAll({ behavior: "wait" });
      await page.context().close();
    }
    half.close();
  });
  await flow(async () => {
    // The report never arrived: the second press posts it.
    const page = await newPage();
    await openReportForm(page);
    await fillIn(page);
    const state = { sent: 0, fail: true };
    await page.route(page.url(), (route) => {
      const request = route.request();
      if (request.method() !== "POST" || !isReport(request.postData() ?? "")) return route.fallback();
      state.sent++;
      return state.fail ? route.abort() : route.fallback();
    });
    await pressPost(page);
    await page.waitForSelector(".modal .report-actions .form-error");
    // Whether it arrived can't be found out: nothing is sent again.
    const reads = /\/rest\/v1\/sighting_reporters/;
    await page.route(reads, (route) => route.abort());
    await page.waitForTimeout(550);
    await page.click(".modal .report-submit");
    await page.waitForFunction(() => document.querySelector(".modal .report-submit:not([aria-disabled])"), null, { timeout: 20000 });
    check("While it can't be found out whether a report arrived, it isn't sent again", state.sent === 1 && (await page.locator(".modal .report-actions .form-error").count()) === 1, `${state.sent} sent`);
    await page.unroute(reads);
    state.fail = false;
    await page.waitForTimeout(550);
    await page.click(".modal .report-submit");
    const said = await waitNotice(page, /posted/i).then(() => true, () => false);
    check("A report that never arrived is posted by the second press", said && (await own(page)) === 1, JSON.stringify({ said, own: await own(page) }));
    await page.context().close();
  });
  await flow(async () => {
    // The details box: what is typed there doesn't go to a browser's online
    // spellcheck, like the location's.
    const page = await newPage();
    await openReportForm(page, { nearby: true });
    check("The details aren't given to the browser's spellcheck", (await page.locator(".modal textarea").getAttribute("spellcheck")) === "false");

    // A tap on a sighting nearby, with something entered.
    await fillIn(page);
    const asked = [];
    let answer = false;
    page.on("dialog", (dialog) => {
      asked.push(dialog.message());
      return answer ? dialog.accept() : dialog.dismiss();
    });
    const row = page.locator(".modal .nearby-row").first();
    await row.click();
    await page.waitForTimeout(300);
    const kept = await page.locator(".modal textarea").inputValue({ timeout: 1000 }).catch(() => null);
    check("A sighting nearby asks before the report is thrown away", asked.length === 1 && kept === typed, JSON.stringify({ asked: asked.length, kept: kept !== null }));
    answer = true;
    if (kept !== null) await row.click();
    const shown = await page.waitForSelector(".detail-card", { timeout: 3000 }).then(() => true, () => false);
    check("...and shows the sighting after a yes", shown && (await page.locator(".modal .report-form").count()) === 0);
    await page.locator(".detail-card .icon-button").first().click();
    asked.length = 0;
    await openReportForm(page, { nearby: true });
    await row.click();
    check("...and doesn't ask when nothing was entered", await page.waitForSelector(".detail-card", { timeout: 3000 }).then(() => asked.length === 0, () => false), `${asked.length} asked`);
    await page.context().close();
  });
  await flow(async () => {
    // A vote waits for the phone's location. The card closes, or another one
    // opens, before it comes.
    for (const how of ["closed", "another card", "a report"]) {
      const page = await newPage({
        before: async (context) => {
          await context.grantPermissions(["geolocation"], { origin: url });
          await context.addInitScript(() => {
            const waiting = [];
            window.__here = () => waiting.splice(0).forEach((give) => give({ coords: { latitude: 39.958, longitude: -75.158, accuracy: 10 }, timestamp: Date.now() }));
            window.__waiting = () => waiting.length;
            navigator.geolocation.getCurrentPosition = (give) => void waiting.push(give);
          });
        },
      });
      const votes = [];
      page.on("request", (request) => {
        if (request.method() === "POST" && (request.postData() ?? "").includes('"vote"')) votes.push(1);
      });
      await page.locator(".report-list .report-row").filter({ hasText: "Spring Garden Street" }).click();
      await opened(page, ".detail-card");
      await page.waitForFunction(() => window.__waiting() > 0);
      await page.evaluate(() => window.__here());
      await page.click(".detail-card .vote-up");
      await page.waitForFunction(() => window.__waiting() > 0);
      if (how === "closed") await page.locator(".detail-card .icon-button").first().click();
      else if (how === "another card") await page.locator(".report-list .report-row").filter({ hasNotText: "Spring Garden Street" }).first().click();
      else await page.click(".report-button");
      await page.waitForTimeout(300);
      await page.evaluate(() => window.__here());
      await page.waitForTimeout(800);
      check(`A vote that was still waiting for the location isn't sent once its card is gone (${how})`, votes.length === 0 && !/Thanks/.test(await notice(page)), `${votes.length} sent`);
      await page.context().close();
    }
  });
  await flow(async () => {
    // One lost request for a photo: it is asked for again once the
    // connection is back, or the page is in front again.
    for (const how of ["online", "in front again"]) {
      const page = await newPage();
      let lost = 0;
      const asked = [];
      await page.route(page.url(), (route) => {
        const position = Number((route.request().method() === "POST" ? (route.request().postData() ?? "") : "").match(/"position":(\d)/)?.[1]);
        if (!position) return route.fallback();
        asked.push(position);
        return position === 1 && !lost++ ? route.abort() : route.fallback();
      });
      await page.locator(".report-list .report-row").filter({ hasText: "Spring Garden Street" }).click();
      await opened(page, ".detail-card");
      await page.waitForFunction(() => document.querySelectorAll(".detail-photo img").length === 1, null, { timeout: 5000 });
      await page.waitForTimeout(300);
      await page.evaluate((how) => (how === "online" ? window.dispatchEvent(new Event("online")) : document.dispatchEvent(new Event("visibilitychange"))), how);
      const both = await page.waitForFunction(() => document.querySelectorAll(".detail-photo img").length === 2, null, { timeout: 5000 }).then(() => true, () => false);
      check(`A photo that couldn't be loaded is asked for again (${how})`, both && asked.join() === "1,2,1", asked.join());
      await page.context().close();
    }
  });
  await flow(async () => {
    // The sightings are asked for newest first, both by the page's first
    // request and by the reloads: a project answers with a limited number.
    const asked = [];
    const page = await newPage({ before: (context) => context.on("request", (request) => /\/rest\/v1\/sightings\?/.test(request.url()) && asked.push(new URL(request.url()).searchParams.get("order"))) });
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.waitForTimeout(1000);
    check("The sightings are asked for newest first", asked.length > 1 && asked.every((order) => order === "created_at.desc"), JSON.stringify(asked));
    await page.context().close();
  });
}

if (wants("card")) {
  // The card of somebody else's sighting, which has two photos.
  const nearIt = { latitude: 39.958, longitude: -75.158 };
  const openCard = async (page) => {
    await page.locator(".report-list .report-row").filter({ hasText: "Spring Garden Street" }).click();
    await opened(page, ".detail-card");
  };
  const loaded = (page, count) =>
    page.waitForFunction((count) => document.querySelectorAll(".detail-photo img").length === count, count, { timeout: 5000 }).then(() => true, () => false);
  // The photos and votes the server is asked for, in order. Each photo's
  // answer waits for its gate.
  const holdPhotos = async (page) => {
    const asked = [];
    const answers = [gate(), gate()];
    await page.route(page.url(), async (route) => {
      const request = route.request();
      const body = request.method() === "POST" ? (request.postData() ?? "") : "";
      const position = Number(body.match(/"position":(\d)/)?.[1]);
      if (position) asked.push(`photo ${position}`);
      else if (body.includes('"vote"')) asked.push("vote");
      if (!position) return route.fallback();
      const response = await route.fetch().catch(() => null);
      await answers[position - 1].opened;
      if (response) await route.fulfill({ response }).catch(() => {});
    });
    return { asked, answers };
  };
  {
    const page = await newPage({ position: nearIt });
    const { asked, answers } = await holdPhotos(page);
    await openCard(page);
    await page.locator(".vote-up").click();
    await page.waitForTimeout(500);
    answers[0].open();
    const thanked = await page.waitForFunction(() => document.querySelector(".notice")?.textContent.startsWith("Thanks for confirming"), null, { timeout: 5000 }).then(() => true, () => false);
    check("A vote on a card that is loading its photos waits for one photo, not for all", thanked, asked.join(", "));
    answers[1].open();
    check("...and then both photos show", await loaded(page, 2), asked.join(", "));
    await page.context().close();
  }
  {
    const page = await newPage();
    const { asked, answers } = await holdPhotos(page);
    await openCard(page);
    await page.locator(".detail-card .icon-button").first().click();
    await page.waitForSelector(".detail-card", { state: "detached" });
    await page.waitForTimeout(500);
    answers[0].open();
    await page.waitForTimeout(1500);
    check("A card that is closed asks for no more photos", asked.join(", ") === "photo 1", asked.join(", "));
    answers[1].open();
    await openCard(page);
    check("...and opened again it shows them all", await loaded(page, 2), asked.join(", "));
    await page.context().close();
  }
  for (const size of ["1280x800", "390x844"]) {
    const page = await newPage({ size });
    if (size === "390x844") await page.click(".rail-reports");
    await openCard(page);
    await loaded(page, 2);
    await page.locator(".detail-photo").nth(1).click();
    await viewer(page).waitFor();
    const start = page.url();
    // The photo has its own step in the history a few thousandths of a second
    // after it shows: sooner than anyone can press Back, but not this test.
    await page.waitForFunction(() => history.state?.icepikDepth === 2);
    await page.goBack();
    await page.waitForTimeout(700);
    const [photo, card] = [await viewer(page).count(), await page.locator(".detail-card").count()];
    check(`Back closes the photo and keeps the card (${size})`, !photo && card === 1, JSON.stringify({ photo, card }));
    check("...with focus on that photo's button", await page.evaluate(() => document.activeElement === document.querySelectorAll(".detail-photo")[1]));
    await page.goBack();
    await page.waitForTimeout(700);
    check("...and a second Back closes the card, not ICEPik", page.url() === start && (await page.locator(".detail-card").count()) === 0 && (await page.locator(".report-button").count()) === 1, JSON.stringify({ same: page.url() === start }));
    await page.context().close();
  }
  {
    // A notice's 20 seconds, in 1.5.
    const page = await newPage({
      size: "390x844",
      before: (context) =>
        context.addInitScript(() => {
          const real = window.setTimeout;
          window.setTimeout = (run, ms, ...rest) => real(run, ms === 20000 ? 1500 : ms, ...rest);
        }),
    });
    await page.click(".rail-reports");
    await openCard(page);
    await loaded(page, 2);
    await page.locator(".detail-photo").first().click();
    await viewer(page).waitFor();
    await page.evaluate(() => void window.dispatchEvent(new Event("offline")));
    await waitNotice(page, /^Connection lost/);
    await page.waitForTimeout(2500);
    // What screen readers are told from here on.
    await page.evaluate(() => {
      window.__told = "";
      const line = [...document.querySelectorAll(".app > p.visually-hidden[role=status]")].at(-1);
      new MutationObserver(() => (window.__told += line.textContent)).observe(line, { subtree: true, childList: true, characterData: true });
    });
    await page.keyboard.press("Escape");
    await viewer(page).waitFor({ state: "detached" });
    await page.waitForTimeout(500);
    check("A notice that came while a photo was open is there when it closes", await page.locator(".notice").isVisible());
    check("...and screen readers hear it then", /^Connection lost/.test(await page.evaluate(() => window.__told)));
    await page.waitForTimeout(2000);
    check("...and it goes by itself after its time", (await page.locator(".notice").count()) === 0);
    await page.context().close();
  }
}

if (wants("allowed")) {
  const page = await newPage();
  const account = await saveAccount(page);
  await mock("age", { method: "POST", body: { username: account.username } });
  // The browser learns the account's age from a new sign-in.
  await login(page, account);
  await openReportForm(page);
  const add = page.locator(".modal .add-photos");
  check("An account saved over an hour ago sees Add photos", await add.isVisible());
  const warning = await page.locator(".modal .photo-section small").first().textContent();
  check("The form asks to cover faces and license plates", /faces/.test(warning) && /license plates/.test(warning), warning);
  check("Add photos is described by the warning", (await add.getAttribute("aria-describedby"))?.length > 0);
  await shot(page, "report-photos-empty");

  // The rest of the form is kept through every refused file.
  await page.locator(".modal .choice").first().click();
  const details = page.locator(".modal .add-details:not(.add-photos)");
  if (await details.count()) await details.click();
  await page.locator(".modal textarea").fill("Photo check: three photos");

  const set = await testPhotos();
  await choose(page, [file("street.jpg", "image/jpeg", set.exif)], { keep: true });
  check("A JPEG with camera and GPS data is taken", (await previews(page)) === 1);
  check("A chosen photo opens large by itself", (await viewer(page).count()) === 1);
  check("The photo's heading says which it is", (await viewer(page).locator("h2").textContent()) === "Photo 1 of 1");
  check("The photo says to tap faces and license plates", /faces and license plates/.test(await viewer(page).locator(".cover-help").textContent()));
  await shot(page, "report-photo-viewer");
  await lookAt(page);
  await viewerButton(page, "Done").click();
  await page.waitForSelector("dialog.photo-viewer", { state: "detached" });
  const onTile = await page.waitForFunction(() => document.activeElement?.matches(".photo-tile"), null, { timeout: 2000 }).then(() => true, () => false);
  check("Done closes the photo; focus goes to its tile", onTile);
  await choose(page, [file("notes.jpg", "image/jpeg", Buffer.from("not an image at all"))]);
  check("A file that isn't a picture is refused with a message", (await previews(page)) === 1 && /Choose a photo/.test(await pickerError(page)), await pickerError(page));
  await choose(page, [file("IMG_0001.HEIC", "image/heic", set.heic)]);
  check("A HEIC photo in a browser that can't open it gets its message", (await previews(page)) === 1 && /can’t be opened here/.test(await pickerError(page)) && /screenshot/.test(await pickerError(page)), await pickerError(page));
  await choose(page, [file("big.jpg", "image/jpeg", set.big)]);
  check("An 11 MB file is refused with a message", (await previews(page)) === 1 && /too big/.test(await pickerError(page)), await pickerError(page));
  await choose(page, [file("red.png", "image/png", set.png), file("green.webp", "image/webp", set.webp), file("blue.jpg", "image/jpeg", set.blue)], { keep: true });
  check("With 3 photos, the add button is gone", (await page.locator(".modal .add-photos").count()) === 0);
  check("The first new photo opens, with Next photo", (await viewer(page).locator("h2").textContent()) === "Photo 2 of 3" && (await viewerButton(page, "Next photo").count()) === 1);
  // Closing it (here with Escape) goes on to the next new one, as Next
  // photo does: none is sent without being shown.
  await page.keyboard.press("Escape");
  const following = await page
    .waitForFunction(() => document.querySelector("dialog.photo-viewer[open] h2")?.textContent === "Photo 3 of 3", null, { timeout: 5000 })
    .then(() => true, () => false);
  check("Closing a new photo shows the next new one, with Done", following && (await viewerButton(page, "Done").count()) === 1);
  await closeViewer(page);
  check("Escape closes the photo and keeps the form", (await page.locator(".modal .report-form").isVisible()) && (await previews(page)) === 3);
  check("A 4th photo is refused with a message; 3 are kept", (await previews(page)) === 3 && /up to 3/i.test(await pickerError(page)), await pickerError(page));

  // Previous and Next go through the report's photos, keeping the covers.
  const heading = (page) => viewer(page).locator("h2").textContent();
  const atPhoto = (page, text) =>
    page.waitForFunction((want) => document.querySelector("dialog.photo-viewer[open] h2")?.textContent === want, text, { timeout: 5000 }).then(() => true, () => false);
  const has = async (page, english) => (await viewerButton(page, english).count()) === 1;
  await page.locator(".modal .photo-tile").first().click();
  await viewer(page).locator(".cover-stage img").waitFor();
  check("The first photo has Next and no Previous", !(await has(page, "Previous")) && (await has(page, "Next")));
  await viewerButton(page, "Next").click();
  check("Next shows the next photo of the report", await atPhoto(page, "Photo 2 of 3"));
  await viewerButton(page, "Next").click();
  check("Next again shows the last photo, with Previous and no Next", (await atPhoto(page, "Photo 3 of 3")) && (await has(page, "Previous")) && !(await has(page, "Next")));
  await viewer(page).locator(".cover-stage img").waitFor();
  await tapPhoto(page, 0.4, 0.4);
  await viewerButton(page, "Previous").click();
  check("Previous shows the photo before", await atPhoto(page, "Photo 2 of 3"));
  await viewerButton(page, "Next").click();
  await atPhoto(page, "Photo 3 of 3");
  await viewer(page).locator(".cover-stage img").waitFor();
  check("A cover is kept when moving to another photo and back", (await coverBoxes(page)).length === 1);
  // Undo starts afresh with each opening; the cover is picked and removed.
  await viewer(page).locator(".photo-cover").first().click();
  await viewerButton(page, "Remove cover").click();
  await page.keyboard.press("Escape");
  await page.waitForSelector("dialog.photo-viewer", { state: "detached" });
  check("Escape after moving between photos closes only the photo", (await page.locator(".modal .report-form").isVisible()) && (await previews(page)) === 3);
  check("The description and category stay through refused files",
    (await page.locator(".modal textarea").inputValue()) === "Photo check: three photos" && (await page.locator(".modal .choice input:checked").count()) === 1);
  await shot(page, "report-photos-three");

  // Only a press that starts on the backdrop closes the photo: one that
  // starts on the photo and slips past the edge doesn't.
  await page.locator(".modal .photo-tile").first().click();
  await viewer(page).locator(".cover-stage img").waitFor();
  await lookAt(page);
  const card = await viewer(page).boundingBox();
  const beside = { x: card.x / 2, y: card.y + card.height / 2 };
  await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2);
  await page.mouse.down();
  await page.mouse.move(beside.x, beside.y, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  check("A press on the photo that ends outside it leaves it open", card.x > 20 && (await viewer(page).count()) === 1 && (await heading(page)) === "Photo 1 of 3");
  if (await viewer(page).count()) await page.mouse.click(beside.x, beside.y);
  check("A tap outside the photo closes it", await page.waitForSelector("dialog.photo-viewer", { state: "detached", timeout: 5000 }).then(() => true, () => false));

  // Cover the first photo with a tap; Bigger, then Undo.
  await page.locator(".modal .photo-tile").first().click();
  await viewer(page).locator(".cover-stage img").waitFor();
  await tapPhoto(page, 0.5, 0.5);
  const tapped = await coverBoxes(page);
  check("A tap on the photo puts a cover there", tapped.length === 1);
  check("The new cover is picked", (await viewer(page).locator('.photo-cover[aria-pressed="true"]').count()) === 1);
  check("Screen readers hear that the cover was added", (await viewer(page).locator('[role="status"]').textContent()) === "Cover 1 added.");
  await shot(page, "report-photo-cover");
  check("The picked cover shows its four corners", (await viewer(page).locator(".cover-handle").count()) === 4);
  // Drag its bottom right corner: wider and taller, by different amounts.
  const handle = await viewer(page).locator('.cover-handle[data-corner="se"]').boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 60, handle.y + handle.height / 2 + 15, { steps: 5 });
  await page.mouse.up();
  const dragged = await coverBoxes(page);
  const wider = percent(dragged[0].width) - percent(tapped[0].width);
  const taller = percent(dragged[0].height) - percent(tapped[0].height);
  check("Dragging a corner changes the width and the height by hand", wider > 0 && taller > 0 && Math.abs(wider - taller) > 2, `${wider.toFixed(1)}% ${taller.toFixed(1)}%`);
  check("The opposite corner stays where it was", dragged[0].left === tapped[0].left && dragged[0].top === tapped[0].top);
  await viewerButton(page, "Undo").click();
  check("Undo takes the change back", (await coverBoxes(page))[0]?.width === tapped[0].width);
  // Without dragging: tap a corner, then the photo where it should go.
  await viewer(page).locator(".photo-cover").first().click();
  await viewer(page).locator('.cover-handle[data-corner="nw"]').click();
  check("A tapped corner says to tap where it should go", /tap where this corner should go/.test(await viewer(page).locator(".cover-help").textContent()));
  await tapPhoto(page, 0.3, 0.3);
  const placed = await coverBoxes(page);
  check("The next tap puts that corner there, without dragging",
    placed.length === 1 && Math.abs(percent(placed[0].left) - 30) < 1 && Math.abs(percent(placed[0].top) - 30) < 1, `${placed[0]?.left} ${placed[0]?.top}`);
  // A corner tapped, then a spot inside the cover: smaller, still without
  // dragging.
  await viewer(page).locator('.cover-handle[data-corner="se"]').click();
  const stage = await viewer(page).locator(".cover-stage img").boundingBox();
  await page.mouse.click(stage.x + stage.width * 0.5, stage.y + stage.height * 0.5);
  const shrunk = await coverBoxes(page);
  const edge = (c, a, b) => percent(c[a]) + percent(c[b]);
  check("Tapping inside the cover puts that corner there, so it gets smaller",
    shrunk.length === 1 && Math.abs(edge(shrunk[0], "left", "width") - 50) < 1 && Math.abs(edge(shrunk[0], "top", "height") - 50) < 1,
    `${shrunk[0]?.width} ${shrunk[0]?.height}`);
  await viewerButton(page, "Undo").click();
  await viewerButton(page, "Undo").click();
  const coveredFrom = await page.locator(".modal .photo-tile img").first().getAttribute("src");
  await viewerButton(page, "Done").click();
  await page.waitForSelector("dialog.photo-viewer", { state: "detached" });
  const repainted = await page
    .waitForFunction((from) => document.querySelector(".modal .photo-tile img")?.getAttribute("src") !== from, coveredFrom, { timeout: 10000 })
    .then(() => true, () => false);
  check("Done paints the cover into a new copy of the photo", repainted);
  // The new copy replaces the tile's picture, not the tile: focus stays.
  check("Focus stays on its tile once the cover is painted in", await page.evaluate(() => document.activeElement === document.querySelector(".modal .photo-tile")));
  // Escape after a click on the photo's words, which takes focus off its
  // buttons: only the photo closes, and nothing asks to throw the report away.
  let asked = 0;
  const onDialog = (dialog) => {
    asked++;
    void dialog.dismiss();
  };
  page.on("dialog", onDialog);
  await page.locator(".modal .photo-tile").first().click();
  await viewer(page).locator(".cover-help").click();
  await page.keyboard.press("Escape");
  await page.waitForSelector("dialog.photo-viewer", { state: "detached", timeout: 5000 }).catch(() => {});
  page.off("dialog", onDialog);
  check("Escape after a click on the photo closes only the photo, without asking",
    asked === 0 && (await viewer(page).count()) === 0 && (await page.locator(".modal .report-form").isVisible()), `asked ${asked}`);

  // By keyboard, on the second photo: Add cover, an arrow, +, Delete.
  await page.locator(".modal .photo-tile").nth(1).focus();
  await page.keyboard.press("Enter");
  await viewer(page).locator(".cover-stage img").waitFor();
  await lookAt(page);
  await viewerButton(page, "Add cover").focus();
  await page.keyboard.press("Enter");
  check("Add cover puts a cover on and focuses it", await page.evaluate(() => document.activeElement?.matches(".photo-cover")));
  const added = await coverBoxes(page);
  await page.keyboard.press("ArrowRight");
  const moved = await coverBoxes(page);
  check("An arrow key moves the cover", parseFloat(moved[0].left) > parseFloat(added[0].left), `${added[0].left} → ${moved[0].left}`);
  await page.keyboard.press("Alt+ArrowRight");
  const stretched = await coverBoxes(page);
  check("Alt and an arrow key change only the width", percent(stretched[0].width) > percent(moved[0].width) && stretched[0].height === moved[0].height);
  await page.keyboard.press("+");
  check("+ makes the cover bigger", percent((await coverBoxes(page))[0].width) > percent(stretched[0].width));
  await page.keyboard.press("Delete");
  check("Delete removes the cover; focus goes to Add cover",
    (await coverBoxes(page)).length === 0 && (await page.evaluate(() => document.activeElement?.textContent)) === "Add cover");
  check("Screen readers hear how many covers are left", (await viewer(page).locator('[role="status"]').textContent()) === "0 covers on this photo.");
  // Back closes only the photo.
  await page.goBack();
  await page.waitForSelector("dialog.photo-viewer", { state: "detached", timeout: 5000 }).catch(() => {});
  check("Back closes the photo and keeps the form", (await viewer(page).count()) === 0 && (await page.locator(".modal .report-form").isVisible()));

  // Remove this photo, then add it back.
  await page.locator(".modal .photo-tile").nth(1).click();
  await lookAt(page);
  await viewerButton(page, "Remove this photo").click();
  await page.waitForSelector("dialog.photo-viewer", { state: "detached" });
  check("Remove this photo takes it out", (await previews(page)) === 2);
  await page.waitForFunction(() => document.activeElement?.matches(".add-photos"), null, { timeout: 2000 }).catch(() => {});
  const focused = await page.evaluate(() => document.activeElement?.matches(".add-photos"));
  check("After Remove, focus moves to Add another photo", focused);
  await choose(page, [file("green.webp", "image/webp", set.webp)]);

  // A second cover on the first photo, and Post pressed while it is still
  // being painted: the report waits for it.
  await page.locator(".modal .photo-tile").first().click();
  await viewer(page).locator(".cover-stage img").waitFor();
  check("A photo opened again keeps its covers", (await coverBoxes(page)).length === 1);
  await tapPhoto(page, 0.85, 0.15);
  await canHold(page);
  await hold(page);
  await lookAt(page);
  await viewerButton(page, "Done").click();
  await held(page, 1);
  const before = new Set((await mock("photos")).map((p) => p.name));
  // The card's request for a photo, kept to send again later as a saved
  // link would be (only the server action can fetch a photo).
  let photoRequest = null;
  page.on("request", (request) => {
    const action = request.headers()["next-action"];
    if (!photoRequest && action && request.postData()?.includes('"position"')) {
      photoRequest = { url: request.url(), headers: request.headers(), body: request.postData() };
    }
  });
  const replay = async () => {
    const response = await page.request.post(photoRequest.url, { headers: photoRequest.headers, data: photoRequest.body });
    return response.text();
  };
  await pressPost(page);
  await page.waitForTimeout(1000);
  const waits = (await page.locator(".modal .report-submit").count()) === 1 && !/posted/i.test(await notice(page));
  check("Post pressed while a cover is being painted waits for it", waits && (await mock("photos")).every((p) => before.has(p.name)), await notice(page));
  await release(page);
  await waitNotice(page, /posted/i);
  check("The report posts with its photos", /posted/i.test(await notice(page)) && !/not all its photos/.test(await notice(page)), await notice(page));
  const stored = (await mock("photos")).filter((p) => !before.has(p.name));
  check("3 files were stored", stored.length === 3, `${stored.length}`);
  check("Every stored file is a JPEG no larger than 1600 px", stored.every((p) => p.markers[0] === "SOI" && Math.max(p.width, p.height) <= 1600 && p.width > 0));
  check("No stored file has EXIF, GPS or any other metadata segment", stored.every((p) => !p.markers.some((m) => /^APP([1-9]|1[0-5])$|^COM$/.test(m))), stored.map((p) => p.markers.join(" ")).join(" | "));
  check("No stored file is the original", stored.every((p) => p.bytes !== set.exif.length));

  // The card.
  await page.waitForSelector(".detail-photos .detail-photo img", { timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll(".detail-photos .detail-photo img").length === 3, null, { timeout: 30000 });
  const sources = await page.locator(".detail-photos img").evaluateAll((imgs) => imgs.map((i) => i.src));
  check("The card shows the 3 photos, from blob: addresses", sources.length === 3 && sources.every((s) => s.startsWith("blob:")));
  const centre = await cardPixel(page, 0, 0.5, 0.5);
  const corner = await cardPixel(page, 0, 0.85, 0.15);
  const open = await cardPixel(page, 0, 0.8, 0.5);
  check("The stored photo is black where it was covered", black(centre) && black(corner), `${centre} ${corner}`);
  check("The stored photo isn't black where it wasn't covered", !black(open), `${open}`);
  await shot(page, "card-photos");
  await page.locator(".detail-photos .detail-photo").first().click();
  await page.waitForSelector("dialog.photo-viewer[open]");
  await shot(page, "photo-viewer");
  const cardHeading = () => page.locator("dialog.photo-viewer[open] h2").textContent();
  check("The card's first photo has Next and no Previous",
    (await viewerButton(page, "Previous").count()) === 0 && (await viewerButton(page, "Next").count()) === 1 && (await cardHeading()) === "Photo 1 of 3");
  await viewerButton(page, "Next").click();
  check("Next shows the card's next photo, in the same view", (await cardHeading()) === "Photo 2 of 3" && (await viewer(page).count()) === 1);
  await viewerButton(page, "Next").click();
  check("On the last photo Next is gone, and focus is on Previous",
    (await cardHeading()) === "Photo 3 of 3" && (await viewerButton(page, "Next").count()) === 0 && (await page.evaluate(() => document.activeElement?.matches(".photo-nav-button"))));
  await viewerButton(page, "Previous").click();
  await viewerButton(page, "Previous").click();
  check("Previous goes back to the first", (await cardHeading()) === "Photo 1 of 3");
  await page.keyboard.press("Escape");
  await page.waitForSelector("dialog.photo-viewer", { state: "detached" }).catch(() => {});
  const viewerClosed = await page.evaluate(() => !document.querySelector("dialog.photo-viewer[open]"));
  const cardOpen = await page.locator(".detail-photos").isVisible();
  check("Escape closes the photo and keeps the card", viewerClosed && cardOpen);
  const back = await page.evaluate(() => document.activeElement?.matches(".detail-photo"));
  check("Focus returns to the photo that was opened", back);

  const posted = stored.map((p) => p.name);
  check("Stored files are named by a random id", posted.every((n) => /^[0-9a-f-]{36}\.jpg$/.test(n)));
  const anonymous = await Promise.all(
    posted.map((name) =>
      fetch(`${MOCK}/storage/v1/object/sighting-photos/${name}`, { headers: { apikey: "test-anon-key", Authorization: "Bearer test-anon-key" } }).then((r) => r.status),
    ),
  );
  check("Storage gives the files to nobody but the server", anonymous.every((status) => status === 404 || status === 400), anonymous.join(","));
  check("The card's photo request was seen", photoRequest !== null);
  const live = photoRequest ? await replay() : "";
  check("Sent again while the pin is on the map, it returns the photo", live.length > 1000 && !live.includes("photoGone"));

  // Hand-made uploads, sent as the app's own request with other contents.
  // A second report with one photo, whose upload request is kept.
  let upload = null;
  page.on("request", (request) => {
    if (!upload && request.headers()["next-action"] && (request.headers()["content-type"] ?? "").startsWith("multipart/")) {
      upload = keepRequest(request);
    }
  });
  await page.keyboard.press("Escape");
  await page.waitForSelector(".detail-card", { state: "detached" }).catch(() => {});
  await openReportForm(page);
  await choose(page, [file("blue.jpg", "image/jpeg", set.blue)]);
  await fillAndPost(page, "Photo check: hand-made uploads");
  await page.waitForFunction(() => document.querySelectorAll(".detail-photos .detail-photo img").length === 1, null, { timeout: 30000 });
  check("The app's upload request was seen", upload !== null);
  if (upload) {
    const known = new Set((await mock("photos")).map((p) => p.name));
    const gps = await sendUpload(page, upload, file("street.jpg", "image/jpeg", set.smallExif));
    const added = (await mock("photos")).filter((p) => !known.has(p.name));
    check("A hand-made upload of a JPEG with GPS is stored without its EXIF segment",
      gps.includes('"ok":true') && added.length === 1 && !added[0].markers.some((m) => /^APP([1-9]|1[0-5])$|^COM$/.test(m)),
      added.map((p) => p.markers.join(" ")).join(" | "));
    check("A hand-made PNG is refused", refusedWith(await sendUpload(page, upload, file("red.png", "image/png", set.png)), "photoInvalid"));
    check("A hand-made 950 KB JPEG is refused by the server's check", refusedWith(await sendUpload(page, upload, file("big.jpg", "image/jpeg", set.overLimit)), "photoInvalid"));
    const before2Mb = (await mock("photos")).length;
    const twoMb = await sendUpload(page, upload, file("big.jpg", "image/jpeg", set.twoMb));
    check("A hand-made 2 MB JPEG is stopped by the server action's body limit", !twoMb.includes('"ok":true') && (await mock("photos")).length === before2Mb);
    check("A hand-made 2000 px JPEG is refused", refusedWith(await sendUpload(page, upload, file("wide.jpg", "image/jpeg", set.wide)), "photoInvalid"));
    check("A hand-made file that isn't a picture is refused", refusedWith(await sendUpload(page, upload, file("x.jpg", "image/jpeg", Buffer.from("not an image at all"))), "photoInvalid"));
    await sendUpload(page, upload, file("blue.jpg", "image/jpeg", set.blue));
    check("A hand-made 4th photo is refused by the database", refusedWith(await sendUpload(page, upload, file("blue.jpg", "image/jpeg", set.blue)), "photoLimit"));
    const anonymous = await newPage();
    check("A hand-made upload from an anonymous account is refused by the database",
      refusedWith(await sendUpload(anonymous, upload, file("blue.jpg", "image/jpeg", set.blue)), "photoNeedsAccount"));
    const stranger = await newPage();
    const strangerAccount = await saveAccount(stranger);
    await mock("age", { method: "POST", body: { username: strangerAccount.username } });
    await login(stranger, strangerAccount);
    check("A hand-made upload to someone else's report is refused by the database",
      refusedWith(await sendUpload(stranger, upload, file("blue.jpg", "image/jpeg", set.blue)), "photoNotYours"));
    await anonymous.context().close();
    await stranger.context().close();
  }

  // The pin expires: the same request fails at once, and the cleanup
  // deletes the files.
  await mock("expire", { method: "POST" });
  const after = photoRequest ? await replay() : "";
  check("Sent again after the pin expires, it fails", after.includes("photoGone") && after.length < 1000);
  const purged = await mock("purge", { method: "POST" });
  const left = (await mock("photos")).filter((p) => posted.includes(p.name));
  check("After the pin expires, the cleanup deletes its photos", left.length === 0, JSON.stringify(purged));
  const fixtures = (await mock("photos")).filter((p) => p.name.startsWith("00000000-0000-4000-9000-"));
  check("The cleanup keeps the photos of pins still on the map", fixtures.length === 2);
  await page.context().close();
}

await browser.close();
check("No page errors", pageErrors.length === 0, pageErrors.join(" | "));

const failures = results.filter((ok) => !ok).length;
console.log(`\n${failures ? `${failures} check(s) FAILED` : "All checks passed"} (${results.length} checks).`);
summary(["checks", "passed", "failed"], [results.length, results.length - failures, failures], failed);
process.exit(failures ? 1 : 0);
