import { describe, expect, it } from "vitest";
import { IMPORT_MAX_BYTES } from "@/lib/api/contract";
import { portalPicture } from "@/test/portal";
import { formatOf, MOST_BYTES, planFor } from "./picture";

const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

describe("telling pictures apart", () => {
  it("goes by what's in the file", async () => {
    const picture = portalPicture({ width: 400, height: 300 });
    expect(formatOf(await picture.clone().png().toBuffer())).toBe("png");
    expect(formatOf(await picture.clone().jpeg().toBuffer())).toBe("jpeg");
    expect(formatOf(await picture.clone().webp().toBuffer())).toBe("webp");
    expect(formatOf(await picture.clone().avif({ effort: 0 }).toBuffer())).toBe("avif");
    expect(formatOf(bytes("\0\0\0\x18ftypheic\0\0\0\0mif1heic"))).toBe("heic");
    expect(formatOf(bytes("%PDF-1.7"))).toBe("pdf");
    expect(formatOf(bytes('<svg xmlns="http://www.w3.org/2000/svg">'))).toBe("svg");
    expect(formatOf(bytes("Dear diary"))).toBeNull();
    expect(formatOf(new Uint8Array())).toBeNull();
  });
});

describe("what to send", () => {
  it("agrees with the server about the most it will take", () => {
    expect(MOST_BYTES).toBe(IMPORT_MAX_BYTES);
  });
  it("sends the file as it is whenever the server can take it", () => {
    expect(planFor({ format: "png", bytes: 300_000, width: 1600, height: 845 })).toEqual({ as: "is" });
    expect(planFor({ format: "jpeg", bytes: 3_500_000, width: 4032, height: 3024 })).toEqual({ as: "is" });
  });
  it("redraws a format the server can't read at its full size", () => {
    expect(planFor({ format: "heic", bytes: 900_000, width: 1600, height: 1200 })).toEqual({ as: "redrawn", scale: 1 });
  });
  it("brings one that's too big down to what the server would read anyway, and no further", () => {
    const plan = planFor({ format: "png", bytes: 9_000_000, width: 5120, height: 2880 });
    expect(plan.as).toBe("redrawn");
    const { scale } = plan as { scale: number };
    expect(5120 * scale * 2880 * scale).toBeCloseTo(6_144_000, -3);
    expect(planFor({ format: "png", bytes: 4_000_000, width: 1800, height: 1200 })).toEqual({ as: "redrawn", scale: 1 });
    expect((planFor({ format: "png", bytes: 400_000, width: 700, height: 14_000 }) as { scale: number }).scale).toBeLessThanOrEqual(12_000 / 14_000);
  });
});
