// Photos on reports: the limits, and the copy the browser makes of each
// chosen file. The original file never leaves the device: the photo is
// decoded, drawn on a canvas and encoded again as a JPEG. A canvas JPEG has
// no EXIF, GPS, XMP, ICC profile, comment or file name, so the place and time
// a photo was taken and the phone that took it are never sent. The server
// checks the bytes again (lib/jpeg.ts) and the database decides who may add
// photos (reserve_sighting_photo in database/icepik_schema.sql).
//
// The limits are imported by the server too, so nothing here touches the
// page until a function is called.

import type { ErrorCode } from "./errors";

export const PHOTO_LIMITS = {
  // Per report.
  count: 3,
  // A chosen file, before the copy is made (what the phone shows as 10 MB).
  fileBytes: 10 * 1024 * 1024,
  // The copy: its longer side, and its size, which keeps each upload inside
  // a server action's 1 MB body limit.
  longEdge: 1600,
  uploadBytes: 900_000,
} as const;

// The picker's filter. HEIC is listed so iPhones hand over their photos as
// they are; Safari decodes them.
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

type PhotoKind = "jpeg" | "png" | "webp" | "heic";

// The type from the file's first bytes, never from its name or MIME type.
function sniffPhoto(head: Uint8Array): PhotoKind | null {
  const at = (offset: number, text: string) =>
    [...text].every((char, i) => head[offset + i] === char.charCodeAt(0));
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpeg";
  if (head[0] === 0x89 && at(1, "PNG")) return "png";
  if (at(0, "RIFF") && at(8, "WEBP")) return "webp";
  if (at(4, "ftyp") && ["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].some((brand) => at(8, brand))) {
    return "heic";
  }
  return null;
}

// A cover hides part of a photo: a solid black rectangle, given as fractions
// of the photo's width and height (x, y: its top-left corner).
export type Cover = { x: number; y: number; w: number; h: number };

// blob is what is sent: the JPEG copy with its covers burned in. original is
// the uncovered copy, kept in memory only while the form is open so the
// covers can still be changed; it is never sent. url is a blob: address of
// blob for the tile; release it with URL.revokeObjectURL when done.
export type PreparedPhoto = { blob: Blob; width: number; height: number; url: string; original: Blob; covers: Cover[] };
export type PrepareResult = { ok: true; photo: PreparedPhoto } | { ok: false; code: ErrorCode };

async function decode(blob: Blob): Promise<HTMLImageElement | null> {
  const source = URL.createObjectURL(blob);
  const image = new Image();
  image.src = source;
  try {
    await image.decode();
    return image.naturalWidth && image.naturalHeight ? image : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(source);
  }
}

// Draws the image at most PHOTO_LIMITS.longEdge on its longer side (smaller
// if the JPEG would be too large), runs paint over it, and encodes the
// canvas as a JPEG within PHOTO_LIMITS.uploadBytes.
async function encode(
  image: HTMLImageElement,
  paint: (context: CanvasRenderingContext2D, width: number, height: number) => void,
): Promise<{ blob: Blob; width: number; height: number } | null> {
  let scale = Math.min(1, PHOTO_LIMITS.longEdge / Math.max(image.naturalWidth, image.naturalHeight));
  for (let round = 0; round < 6; round++) {
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    // White under transparent PNGs; browsers turn the photo the right way
    // up (its EXIF orientation) as they draw it.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, width, height);
    paint(context, width, height);
    for (const quality of [0.82, 0.72, 0.62]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob) {
        canvas.width = canvas.height = 0;
        return null;
      }
      if (blob.size <= PHOTO_LIMITS.uploadBytes) {
        canvas.width = canvas.height = 0;
        return { blob, width, height };
      }
    }
    canvas.width = canvas.height = 0;
    scale *= 0.8;
  }
  return null;
}

// The JPEG copy of a chosen file, or why it can't be added.
export async function preparePhoto(file: File): Promise<PrepareResult> {
  if (file.size > PHOTO_LIMITS.fileBytes) return { ok: false, code: "photoTooBig" };
  const kind = sniffPhoto(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
  if (!kind) return { ok: false, code: "photoType" };
  const image = await decode(file);
  if (!image) return { ok: false, code: kind === "heic" ? "photoHeic" : "photoUnreadable" };
  const copy = await encode(image, () => {});
  if (!copy) return { ok: false, code: "photoUnreadable" };
  return { ok: true, photo: { ...copy, url: URL.createObjectURL(copy.blob), original: copy.blob, covers: [] } };
}

export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

// The photo with these covers burned in: a new JPEG made from the uncovered
// copy (not from the last covered one, so nothing is lost each time), with
// each cover painted solid black over the pixels, and a little beyond its
// edges. What was under a cover is gone from the JPEG: nothing of it is
// sent. No covers: the uncovered copy itself.
export async function coverPhoto(photo: PreparedPhoto, covers: Cover[]): Promise<PrepareResult> {
  if (!covers.length) {
    return { ok: true, photo: { ...photo, blob: photo.original, covers: [], url: URL.createObjectURL(photo.original) } };
  }
  const image = await decode(photo.original);
  if (!image) return { ok: false, code: "photoUnreadable" };
  const copy = await encode(image, (context, width, height) => {
    context.fillStyle = "#000";
    for (const cover of covers) {
      const left = Math.floor(clamp(cover.x, 0, 1) * width) - 2;
      const top = Math.floor(clamp(cover.y, 0, 1) * height) - 2;
      const right = Math.ceil(clamp(cover.x + cover.w, 0, 1) * width) + 2;
      const bottom = Math.ceil(clamp(cover.y + cover.h, 0, 1) * height) + 2;
      context.fillRect(left, top, right - left, bottom - top);
    }
  });
  if (!copy) return { ok: false, code: "photoUnreadable" };
  return { ok: true, photo: { ...copy, url: URL.createObjectURL(copy.blob), original: photo.original, covers } };
}
