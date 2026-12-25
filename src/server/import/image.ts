import "server-only";
import sharp, { type Sharp } from "sharp";
import { ApiError } from "../http/errors";

/**
 * Checks an upload by what it is, not what it's called, then redraws it three ways to be read three times. Redrawing
 * proves it really is a picture, turns it the right way up, and leaves behind everything a phone hides in a photo, such
 * as where it was taken. It all happens in memory: the picture is never written anywhere.
 */

/** One way of looking at the picture. */
export type View = { bytes: Buffer; type: "image/png" | "image/jpeg"; width: number; height: number; colour: boolean };
type Header = { type: "png" | "jpeg" | "webp"; width: number; height: number; animated: boolean };

const MIN_SIDE = 200;
const MAX_SIDE = 12_000;
const MAX_PIXELS = 50_000_000;

/**
 * As it is, half as big again, and that with light and dark swapped and no colour. A model misreads small print the same
 * way every time it sees it at one size, but differently at another, so where the three disagree is where to look (see
 * draft.ts). Of the sizes and treatments tried on a real timetable, these three together missed the least. Twice the size
 * or more was worse, not better.
 */
const LOOKS = [
  { scale: 1, colour: true },
  { scale: 1.5, colour: true },
  { scale: 1.5, colour: false },
];
/** Models charge by the 32-pixel square, and gain nothing from a photo at full size. */
const MOST_PATCHES = 6_000;

const unreadable = (message: string) => new ApiError("unreadable_image", message);

export const preparePicture = async (bytes: Uint8Array): Promise<View[]> => {
  const header = readHeader(bytes);
  if (!header) throw unreadable("That isn't a picture we can read. Use a PNG, JPEG or WebP.");
  if (header.animated) throw unreadable("That picture moves. Use a still one.");
  const { width, height } = header;
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    throw new ApiError("too_large", "That picture is too big. Crop it to the timetable or take a screenshot.");
  }
  if (width < MIN_SIDE || height < MIN_SIDE) throw unreadable("That picture is too small to read. Use the full screenshot.");

  const photo = header.type === "jpeg";
  const base = Math.min(1, Math.sqrt((MOST_PATCHES * 32 * 32) / (width * height)));
  try {
    // Decoded once, at the size it's read at first, so a huge photo isn't unpacked three times.
    const upright = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: "error", pages: 1 }).rotate().flatten({ background: "#ffffff" }).toColourspace("srgb");
    const { data, info } = await resized(upright, Math.max(width, height), base).raw().toBuffer({ resolveWithObject: true });
    return await Promise.all(
      LOOKS.map(async ({ scale, colour }): Promise<View> => {
        let view = resized(sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }), Math.max(info.width, info.height), scale);
        if (!colour) view = view.greyscale().negate();
        const encoded = photo ? view.jpeg({ quality: 92, chromaSubsampling: "4:4:4" }) : view.png({ compressionLevel: 6 });
        const drawn = await encoded.toBuffer({ resolveWithObject: true });
        return { bytes: drawn.data, type: photo ? "image/jpeg" : "image/png", width: drawn.info.width, height: drawn.info.height, colour };
      }),
    );
  } catch {
    throw unreadable("That picture seems to be damaged. Take the screenshot again.");
  }
};

/** Which side is longer can swap when a photo is turned the right way up, so it's fitted into a square. */
const resized = (image: Sharp, longest: number, scale: number) =>
  scale === 1 ? image : image.resize({ width: Math.round(longest * scale), height: Math.round(longest * scale), fit: "inside", kernel: "lanczos3" });

/** The format and size, straight from the file's own header. Null for anything else, however it's labelled. */
export const readHeader = (bytes: Uint8Array): Header | null => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    return readPng(view) ?? readJpeg(view) ?? readWebp(view);
  } catch {
    return null; // ran off the end
  }
};

const ascii = (view: DataView, offset: number, length: number) =>
  Array.from({ length }, (_, i) => String.fromCharCode(view.getUint8(offset + i))).join("");

const readPng = (view: DataView): Header | null => {
  if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a || ascii(view, 12, 4) !== "IHDR") return null;
  // An animated PNG says so in an acTL chunk before the picture itself.
  let animated = false;
  for (let offset = 33; offset + 8 <= view.byteLength; ) {
    const name = ascii(view, offset + 4, 4);
    if (name === "acTL") animated = true;
    if (name === "IDAT" || name === "acTL") break;
    offset += 12 + view.getUint32(offset);
  }
  return sized({ type: "png", width: view.getUint32(16), height: view.getUint32(20), animated });
};

const readJpeg = (view: DataView): Header | null => {
  if (view.getUint16(0) !== 0xffd8) return null;
  for (let offset = 2; offset + 9 <= view.byteLength; ) {
    if (view.getUint8(offset) !== 0xff) return null;
    const marker = view.getUint8(offset + 1);
    if (marker === 0xff) {
      offset++; // padding
      continue;
    }
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) return sized({ type: "jpeg", width: view.getUint16(offset + 7), height: view.getUint16(offset + 5), animated: false });
    if (marker === 0xda || marker === 0xd9) return null; // the picture started without saying how big it is
    offset += 2 + view.getUint16(offset + 2);
  }
  return null;
};

const readWebp = (view: DataView): Header | null => {
  if (ascii(view, 0, 4) !== "RIFF" || ascii(view, 8, 4) !== "WEBP") return null;
  const chunk = ascii(view, 12, 4);
  if (chunk === "VP8 ") {
    if (view.getUint8(23) !== 0x9d || view.getUint8(24) !== 0x01 || view.getUint8(25) !== 0x2a) return null;
    return sized({ type: "webp", width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff, animated: false });
  }
  if (chunk === "VP8L") {
    if (view.getUint8(20) !== 0x2f) return null;
    const bits = view.getUint32(21, true);
    return sized({ type: "webp", width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, animated: false });
  }
  if (chunk === "VP8X") {
    const u24 = (offset: number) => view.getUint16(offset, true) | (view.getUint8(offset + 2) << 16);
    return sized({ type: "webp", width: u24(24) + 1, height: u24(27) + 1, animated: (view.getUint8(20) & 0x02) !== 0 });
  }
  return null;
};

const sized = (header: Header) => (header.width > 0 && header.height > 0 ? header : null);
