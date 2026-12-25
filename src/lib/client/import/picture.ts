import { LOOK_WIDTH, type Pixels } from "./locate";

/**
 * Gets a picture ready to send. Nearly always that means doing nothing: shrinking and JPEG both cause misreadings, so the file goes
 * exactly as it was chosen if the server can take it. Only one that's too big, or in a format the server can't read, is drawn again,
 * without losing anything if that fits, and no smaller than it has to be.
 */

export type Picture = { blob: Blob; width: number; height: number };

/** Something about the file itself, said to the student. A full stop splits what's wrong from what to do, like the server's messages. */
export class PictureError extends Error {
  name = "PictureError";
}

export type Format = "png" | "jpeg" | "webp" | "gif" | "bmp" | "avif" | "heic" | "tiff" | "pdf" | "svg" | null;

/** What a file really is, whatever it's called. */
export const formatOf = (bytes: Uint8Array): Format => {
  const text = String.fromCharCode(...bytes.subarray(0, 64));
  if (text.startsWith("\x89PNG")) return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "jpeg";
  if (text.startsWith("RIFF") && text.slice(8, 12) === "WEBP") return "webp";
  if (text.startsWith("GIF8")) return "gif";
  if (text.startsWith("BM")) return "bmp";
  if (text.startsWith("%PDF")) return "pdf";
  if (text.startsWith("II*\0") || text.startsWith("MM\0*")) return "tiff";
  if (text.slice(4, 8) === "ftyp") {
    if (/avi[fs]/.test(text.slice(8, 32))) return "avif";
    if (/hei[cxms]|hev[cx]|mif1|msf1/.test(text.slice(8, 32))) return "heic";
  }
  if (/^\s*(<\?xml|<svg)/.test(text)) return "svg";
  return null;
};

/** IMPORT_MAX_BYTES, written out again because taking it from the contract would bring all of zod to the browser. A test keeps them the same. */
export const MOST_BYTES = 3_500_000;
const SENDABLE: ReadonlySet<Format> = new Set<Format>(["png", "jpeg", "webp"]);
const MIN_SIDE = 200;
const MAX_SIDE = 12_000;
const MAX_PIXELS = 50_000_000;
/** The server reads nothing finer than this (MOST_PATCHES in src/server/import/image.ts), so going down to it loses nothing. */
const USEFUL_PIXELS = 6_000 * 32 * 32;
/** A picture has to be opened to be redrawn, and a phone can only hold so much. */
const MOST_TO_OPEN = 120_000_000;

export type Plan = { as: "is" } | { as: "redrawn"; scale: number };

export const planFor = ({ format, bytes, width, height }: { format: Format; bytes: number; width: number; height: number }): Plan => {
  const fits = bytes <= MOST_BYTES && Math.max(width, height) <= MAX_SIDE && width * height <= MAX_PIXELS;
  if (fits && SENDABLE.has(format)) return { as: "is" };
  const tooBig = !fits;
  return { as: "redrawn", scale: Math.min(1, tooBig ? Math.sqrt(USEFUL_PIXELS / (width * height)) : 1, MAX_SIDE / Math.max(width, height)) };
};

/** Opens a picture at a size. The right way up, whichever way the phone was held. */
const openAt = async (blob: Blob, image: HTMLImageElement, width: number, height: number): Promise<ImageBitmap | HTMLImageElement> => {
  if (typeof createImageBitmap !== "function") return image;
  const size = width < image.naturalWidth ? { resizeWidth: width, resizeHeight: height, resizeQuality: "high" as const } : undefined;
  return createImageBitmap(blob, { imageOrientation: "from-image", ...size }).catch(() => createImageBitmap(image, size)).catch(() => image);
};
const letGo = (source: ImageBitmap | HTMLImageElement) => { if ("close" in source) source.close(); };

/** Knows how big it is, without unpacking it. */
const load = (blob: Blob) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => { resolve(image); setTimeout(() => URL.revokeObjectURL(url), 30_000); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new PictureError("That picture won’t open. It might be damaged, so take the screenshot again.")); };
    image.src = url;
  });

const encode = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob((blob) => resolve(blob && blob.type === type ? blob : null), type, quality));

const draw = async (blob: Blob, image: HTMLImageElement, scale: number) => {
  const [width, height] = [Math.max(1, Math.round(image.naturalWidth * scale)), Math.max(1, Math.round(image.naturalHeight * scale))];
  const source = await openAt(blob, image, width, height);
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  context.fillStyle = "#fff"; // behind anything see-through, as the server does
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, width, height);
  letGo(source);
  return canvas;
};

const redraw = async (blob: Blob, image: HTMLImageElement, scale: number): Promise<Picture | null> => {
  for (let size = scale, tries = 0; tries < 6; size *= 0.85, tries++) {
    const canvas = await draw(blob, image, size);
    const { width, height } = canvas;
    // Quality 1 is lossless WebP where there is such a thing, and PNG where there isn't. A photo of a page is too big for either.
    for (const [type, quality] of [["image/webp", 1], ["image/png", undefined], ["image/jpeg", 0.95], ["image/jpeg", 0.9]] as const) {
      const made = await encode(canvas, type, quality);
      if (made && made.size <= MOST_BYTES) {
        canvas.width = canvas.height = 0;
        return { blob: made, width, height };
      }
    }
    canvas.width = canvas.height = 0;
  }
  return null;
};

const CANT_OPEN: Partial<Record<NonNullable<Format>, string>> = {
  pdf: "That’s a PDF. Open it and take a screenshot of the timetable instead.",
  heic: "This browser can’t open that kind of photo. Take a screenshot of it, or save it as a JPEG.",
};

/** Checks a file and gets it ready. Throws a `PictureError` that says what's wrong with it. */
export const preparePicture = async (file: Blob): Promise<Picture> => {
  let held: ArrayBuffer;
  try {
    held = await file.arrayBuffer(); // a copy, so it can be sent again even if the file's moved
  } catch {
    throw new PictureError("That file couldn’t be opened. Try choosing it again.");
  }
  const format = formatOf(new Uint8Array(held, 0, Math.min(64, held.byteLength)));
  if (!format || format === "pdf" || format === "svg") throw new PictureError((format && CANT_OPEN[format]) ?? "That isn’t a picture. Choose a screenshot or a photo of your timetable.");
  const blob = new Blob([held], { type: `image/${format}` });
  const image = await load(blob).catch((error: unknown) => {
    throw CANT_OPEN[format] ? new PictureError(CANT_OPEN[format]) : error;
  });
  const { naturalWidth: width, naturalHeight: height } = image;
  if (width < MIN_SIDE || height < MIN_SIDE) throw new PictureError("That picture is too small to read. Use the full screenshot.");

  const plan = planFor({ format, bytes: blob.size, width, height });
  if (plan.as === "is") return { blob, width, height };
  const made = width * height <= MOST_TO_OPEN ? await redraw(blob, image, plan.scale).catch(() => null) : null;
  if (!made) throw new PictureError("That picture is too big. Crop it to the timetable or take a screenshot.");
  return made;
};

/** A small copy to look for the classes in. */
export const pixelsOf = async ({ blob, width, height }: Picture): Promise<Pixels | null> => {
  const scale = Math.min(1, LOOK_WIDTH / width);
  const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
  if (h > LOOK_WIDTH * 3) return null; // nothing like a week
  const source = await openAt(blob, await load(blob), w, h);
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, w, h);
  letGo(source);
  const { data } = context.getImageData(0, 0, w, h);
  canvas.width = canvas.height = 0;
  return { data, width: w, height: h };
};

/** Runs something that stops for breath a little at a time, in the gaps between frames. */
export const inPieces = <T>(work: Generator<void, T>, signal: AbortSignal) =>
  new Promise<T>((resolve, reject) => {
    const go = () => {
      if (signal.aborted) return reject(new DOMException("Stopped", "AbortError"));
      const until = performance.now() + 5;
      for (;;) {
        const step = work.next();
        if (step.done) return resolve(step.value);
        if (performance.now() > until) break;
      }
      setTimeout(go, 12);
    };
    go();
  });

/** The first picture in something dropped or pasted. */
export const pictureIn = (data: DataTransfer | null): File | null => {
  const files = [...(data?.files ?? [])];
  return files.find((f) => f.type.startsWith("image/")) ?? files[0] ?? null;
};
