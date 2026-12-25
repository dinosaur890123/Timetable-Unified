import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { ApiError } from "../http/errors";
import { preparePicture, readHeader } from "./image";

const picture = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#224466" } });
const code = (bytes: Uint8Array) => preparePicture(bytes).then(() => "fine", (error) => (error instanceof ApiError ? error.code : error));

/** A PNG's header with nothing behind it, claiming to be any size. */
const claiming = (width: number, height: number) => {
  const bytes = new Uint8Array(64);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x89504e47);
  view.setUint32(4, 0x0d0a1a0a);
  view.setUint32(8, 13);
  bytes.set(new TextEncoder().encode("IHDR"), 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
};

describe("knowing a picture when it sees one", () => {
  it("reads the size from each format's own header", async () => {
    const all = {
      png: await picture(640, 480).png().toBuffer(),
      jpeg: await picture(640, 480).jpeg().toBuffer(),
      progressive: await picture(640, 480).jpeg({ progressive: true }).toBuffer(),
      webp: await picture(640, 480).webp().toBuffer(),
      lossless: await picture(640, 480).webp({ lossless: true }).toBuffer(),
      extended: await picture(640, 480).ensureAlpha(0.5).webp().toBuffer(),
      exif: await picture(640, 480).withExif({ IFD0: { Artist: "x".repeat(300) } }).jpeg().toBuffer(),
    };
    for (const [name, bytes] of Object.entries(all)) expect(readHeader(bytes), name).toMatchObject({ width: 640, height: 480, animated: false });
  });

  it("isn't taken in by a name or a first few bytes", async () => {
    const text = new TextEncoder().encode("<svg onload=alert(1)>".repeat(50));
    for (const bytes of [new Uint8Array(), new Uint8Array(3), text, new TextEncoder().encode("GIF89a".padEnd(100)), new Uint8Array([0xff, 0xd8, 0xff]), new TextEncoder().encode("RIFF1234WEBPVP8 ")]) {
      expect(readHeader(bytes)).toBeNull();
      expect(await code(bytes)).toBe("unreadable_image");
    }
    expect(await code(claiming(800, 600))).toBe("unreadable_image");
    const cut = (await picture(800, 600).png().toBuffer()).subarray(0, 200);
    expect(await code(cut)).toBe("unreadable_image");
  });

  it("turns down sizes it can't use, before unpacking anything", async () => {
    expect(await code(claiming(60_000, 60_000))).toBe("too_large");
    expect(await code(claiming(12_001, 300))).toBe("too_large");
    expect(await code(claiming(0, 300))).toBe("unreadable_image");
    expect(await code(await picture(150, 900).png().toBuffer())).toBe("unreadable_image");
  });

  it("turns down ones that move", async () => {
    const stills = await Promise.all(["#111", "#eee"].map((background) => sharp({ create: { width: 300, height: 300, channels: 3, background } }).png().toBuffer()));
    const frames = await sharp(stills, { join: { animated: true } }).webp({ loop: 0, delay: [100, 100] }).toBuffer();
    expect(readHeader(frames)?.animated).toBe(true);
    expect(await code(frames)).toBe("unreadable_image");
  });
});

describe("drawing it again", () => {
  it("makes three looks: as it is, bigger, and bigger with light and dark swapped", async () => {
    const views = await preparePicture(await picture(1600, 845).webp().toBuffer());
    expect(views.map(({ width, height, colour, type }) => [width, height, colour, type])).toEqual([
      [1600, 845, true, "image/png"],
      [2400, 1268, true, "image/png"],
      [2400, 1268, false, "image/png"],
    ]);
    const pixel = await sharp(views[2].bytes).toColourspace("srgb").removeAlpha().extract({ left: 5, top: 5, width: 1, height: 1 }).raw().toBuffer();
    const normal = await sharp(views[1].bytes).greyscale().toColourspace("srgb").removeAlpha().extract({ left: 5, top: 5, width: 1, height: 1 }).raw().toBuffer();
    expect(pixel[0]).toBe(255 - normal[0]);
  });

  it("brings a huge photo down to size", async () => {
    const [first, second] = await preparePicture(await picture(4032, 3024).jpeg().toBuffer());
    expect(first.width * first.height).toBeLessThanOrEqual(6_100 * 1024);
    expect(second.width / first.width).toBeCloseTo(1.5, 1);
    expect(first.type).toBe("image/jpeg");
  });

  it("turns a sideways photo up the right way, and leaves its secrets behind", async () => {
    const photo = await picture(1200, 800)
      .withExif({ IFD0: { Artist: "A Student", Make: "Phone" }, IFD3: { GPSLatitude: "33/1 53/1 0/1", GPSLatitudeRef: "S" } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const views = await preparePicture(photo);
    expect([views[0].width, views[0].height]).toEqual([800, 1200]);
    for (const { bytes } of views) {
      const metadata = await sharp(bytes).metadata();
      expect(metadata.exif).toBeUndefined();
      expect(metadata.orientation ?? 1).toBe(1);
    }
  });
});
