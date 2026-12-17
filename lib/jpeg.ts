// A JPEG's structure, read without decoding it, for the photo upload
// (app/actions/photos.ts). No imports: server actions and the checks in
// scripts/ use it.
//
// The browser re-encodes every photo before it's sent (lib/photos.ts), so a
// photo from the app never carries EXIF, GPS or camera data. The server
// doesn't trust that: anyone can call the action with any bytes. So it walks
// the file's markers up to the image data, reads the size from the frame
// header and rebuilds the file without any APP1 to APP15 segment (EXIF, XMP,
// ICC profiles, Photoshop and maker data) or comment. Only APP0 (JFIF), the
// tables, the frame header and the image data are kept.

export type JpegInfo = { width: number; height: number; bytes: Uint8Array };

const SOI = 0xd8;
const EOI = 0xd9;
const SOS = 0xda;
const COM = 0xfe;
const APP0 = 0xe0;

// Frame headers (SOF0 to SOF15, without DHT, JPG and DAC).
function isFrameHeader(marker: number) {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

// A clean copy of the JPEG and its size, or null when the bytes aren't a
// JPEG this server accepts.
export function cleanJpeg(input: Uint8Array): JpegInfo | null {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== SOI) return null;
  const kept: Uint8Array[] = [input.subarray(0, 2)];
  let width = 0;
  let height = 0;
  let at = 2;
  while (at < input.length) {
    if (input[at] !== 0xff) return null;
    // Fill bytes (0xFF repeated) may come before a marker.
    while (at < input.length && input[at] === 0xff) at++;
    if (at >= input.length) return null;
    const marker = input[at];
    const start = at - 1;
    at++;
    if (marker === EOI) return null; // no image data
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) return null; // not before SOS
    if (at + 2 > input.length) return null;
    const length = (input[at] << 8) | input[at + 1];
    if (length < 2 || at + length > input.length) return null;
    const end = at + length;
    if (isFrameHeader(marker)) {
      if (length < 8) return null;
      height = (input[at + 3] << 8) | input[at + 4];
      width = (input[at + 5] << 8) | input[at + 6];
    }
    const metadata = (marker > APP0 && marker <= 0xef) || marker === COM;
    if (!metadata) kept.push(input.subarray(start, end));
    at = end;
    if (marker === SOS) {
      // The rest is the image data, up to and including EOI.
      const rest = input.subarray(at);
      if (rest.length < 2 || rest[rest.length - 2] !== 0xff || rest[rest.length - 1] !== EOI) return null;
      kept.push(rest);
      if (!width || !height) return null;
      const bytes = new Uint8Array(kept.reduce((sum, part) => sum + part.length, 0));
      let offset = 0;
      for (const part of kept) {
        bytes.set(part, offset);
        offset += part.length;
      }
      return { width, height, bytes };
    }
  }
  return null;
}

// The markers of a JPEG up to its image data, for checks: ["SOI", "APP0",
// "DQT", ...]. Never the data inside them.
export function jpegMarkers(input: Uint8Array): string[] {
  const names: Record<number, string> = { 0xd8: "SOI", 0xdb: "DQT", 0xc4: "DHT", 0xda: "SOS", 0xdd: "DRI", 0xfe: "COM" };
  const out: string[] = [];
  if (input[0] !== 0xff || input[1] !== SOI) return out;
  out.push("SOI");
  let at = 2;
  while (at + 4 <= input.length && input[at] === 0xff) {
    const marker = input[at + 1];
    const length = (input[at + 2] << 8) | input[at + 3];
    out.push(
      names[marker] ??
        (marker >= 0xe0 && marker <= 0xef ? `APP${marker - 0xe0}` : isFrameHeader(marker) ? `SOF${marker - 0xc0}` : `0x${marker.toString(16)}`),
    );
    if (marker === SOS) break;
    at += 2 + length;
  }
  return out;
}
