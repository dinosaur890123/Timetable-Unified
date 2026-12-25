import { describe, expect, it } from "vitest";
import { planLanding, tilesFor } from "./engine";

const colour: [number, number, number] = [1, 0, 0];
const rows = (plan: Float32Array) => Array.from({ length: plan.length / 14 }, (_, i) => [...plan.subarray(i * 14, i * 14 + 14)]);

describe("the dots", () => {
  it("are fine enough to be dots, and never too many", () => {
    for (const [w, h] of [[350, 185], [1000, 528], [2400, 1300], [40, 900], [300, 4000]]) {
      const { across, down } = tilesFor(w, h);
      expect(across * down, `${w}x${h}`).toBeLessThanOrEqual(15_600);
      expect(across).toBeGreaterThan(0);
      expect(down).toBeGreaterThan(0);
    }
  });
  it("cover a class exactly when they arrive, with no gaps or overlaps", () => {
    const to = { left: 100, top: 50, width: 163, height: 89 };
    const landed = rows(planLanding({ across: 40, down: 20 }, [{ from: { x: 0.1, y: 0.2, w: 0.2, h: 0.25 }, to, after: 0.1 }], [colour])).filter((r) => r[11] >= 0);
    const area = landed.reduce((sum, r) => sum + r[2] * 2 * (r[3] * 2), 0);
    expect(area).toBeCloseTo(to.width * to.height, 0);
    expect(Math.min(...landed.map((r) => r[0] - r[2]))).toBeCloseTo(to.left, 3);
    expect(Math.max(...landed.map((r) => r[1] + r[3]))).toBeCloseTo(to.top + to.height, 3);
  });
  it("use every piece of the picture, whether or not it has somewhere to go", () => {
    const plan = rows(planLanding({ across: 30, down: 10 }, [{ from: { x: 0, y: 0, w: 0.5, h: 0.5 }, to: { left: 0, top: 0, width: 600, height: 300 }, after: 0 }], [colour]));
    expect(new Set(plan.map((r) => `${r[12]},${r[13]}`)).size).toBe(300);
    // Big blocks are made of more dots, not bigger ones.
    expect(Math.max(...plan.map((r) => r[2] * 2))).toBeLessThan(17);
  });
});
