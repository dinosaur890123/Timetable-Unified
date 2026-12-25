import { expect, test, type Page } from "@playwright/test";

const LEAD = "Your timetable, live. Add it with one screenshot, for Sydney Girls High School.";
const progress = (page: Page) => page.locator(".lp").evaluate(el => Number(el.style.getPropertyValue("--lp-t")));

/** Collects anything the page complains about, hydration mismatches included. */
const complaints = (page: Page) => {
  const heard: string[] = [];
  page.on("pageerror", error => heard.push(error.message));
  page.on("console", message => {
    if (message.type() === "error" && !/Failed to load resource/.test(message.text())) heard.push(message.text());
  });
  return heard;
};

test.describe("with no JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the words are in the page and can be read", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Synchron." })).toBeVisible();
    await expect(page.getByText(LEAD)).toBeVisible();
    await expect(page.getByRole("link", { name: "Get started" })).toHaveAttribute("href", "/sign-up");
    await expect(page.locator("html")).not.toHaveAttribute("data-intro", /./);
  });
});

test("arrives once, without anything jumping or complaining", async ({ page }) => {
  const heard = complaints(page);
  await page.addInitScript(() => {
    const log = { shift: 0, seen: [] as number[] };
    Object.assign(window, { __log: log });
    new PerformanceObserver(list => list.getEntries().forEach(entry => { log.shift += (entry as unknown as { value: number }).value; }))
      .observe({ type: "layout-shift", buffered: true });
    // How much of the lead shows, every frame. It should only ever go up.
    const watch = () => {
      const lead = document.querySelector(".lp-lead");
      if (lead) log.seen.push(document.documentElement.hasAttribute("data-intro") ? 0 : Number(getComputedStyle(lead).opacity));
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await page.goto("/");
  await expect.poll(() => progress(page), { timeout: 20_000 }).toBe(1);
  await expect(page.locator(".lp")).not.toHaveAttribute("data-arriving", /.*/);
  await expect(page.locator("html")).not.toHaveAttribute("data-intro", /.*/);

  const { shift, seen } = await page.evaluate(() => (window as unknown as { __log: { shift: number; seen: number[] } }).__log);
  expect(shift).toBe(0);
  expect(seen[0]).toBe(0);
  expect(seen.at(-1)).toBe(1);
  expect(seen.every((opacity, i) => i === 0 || opacity >= seen[i - 1])).toBe(true);
  expect(heard).toEqual([]);
});

test("glides into the sign-up page on the same canvas, and back", async ({ page }) => {
  const heard = complaints(page);
  await page.goto("/");
  await expect.poll(() => progress(page), { timeout: 20_000 }).toBe(1);
  await page.locator("canvas").evaluate(el => { el.id = "the-one"; });

  await page.getByRole("link", { name: "Get started" }).click();
  await expect(page.getByRole("heading", { name: "Create your account." })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(1);
  await expect(page.locator("canvas#the-one")).toHaveCount(1);

  await page.getByRole("link", { name: "Synchron, back to the start" }).click();
  await expect(page.getByRole("heading", { name: "Synchron." })).toBeVisible();
  await expect(page.locator("canvas#the-one")).toHaveCount(1);
  expect(await progress(page)).toBe(1); // no second arrival
  expect(heard).toEqual([]);
});

test("someone with a session cookie goes to the app", async ({ request }) => {
  for (const name of ["better-auth.session_token", "__Secure-better-auth.session_token"]) {
    const response = await request.get("/", { maxRedirects: 0, headers: { cookie: `${name}=abc.def` } });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toBe("/today");
  }
  expect((await request.get("/", { maxRedirects: 0 })).status()).toBe(200);
  // And the page the app sends a stale session to doesn't send it back.
  expect((await request.get("/sign-in", { maxRedirects: 0, headers: { cookie: "better-auth.session_token=stale" } })).status()).toBe(200);
});

test.describe("with reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("everything is simply there", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("canvas")).toHaveCount(1);
    expect(await progress(page)).toBe(1);
    await expect(page.locator(".lp")).not.toHaveAttribute("data-arriving", /.*/);
    await expect(page.getByText(LEAD)).toBeVisible();
  });

  test("the day can be moved with the keyboard", async ({ page }) => {
    await page.goto("/");
    const slider = page.getByRole("slider", { name: "Time of the sample school day" });
    await expect(slider).toHaveAttribute("aria-valuetext", /Period 1\. Mathematics, room 201\. 30 minutes to the bell/);
    await slider.focus();
    const say = async (key: string, words: RegExp) => {
      await page.keyboard.press(key);
      await expect(slider).toHaveAttribute("aria-valuetext", words);
    };
    await say("Home", /ready when you are, Before school/);
    await say("PageUp", /Period 1/);
    await say("End", /even when you are offline\., After school/);
    await say("PageDown", /After school/);
    await say("PageDown", /Period 5\. History/);
    await say("ArrowLeft", /Hive\. History/);
  });

  test("the ring can be dragged, and stops at the end of the day", async ({ page }) => {
    await page.goto("/");
    const slider = page.getByRole("slider");
    await expect(slider).toHaveAttribute("aria-valuetext", /Period 1/);
    const dial = (await page.locator(".lp-dial").boundingBox())!;
    const at = (degrees: number) => [
      dial.x + dial.width / 2 + Math.sin(degrees * Math.PI / 180) * dial.width * 0.437,
      dial.y + dial.height / 2 - Math.cos(degrees * Math.PI / 180) * dial.height * 0.437,
    ] as const;
    await page.mouse.move(...at(36));
    await page.mouse.down();
    for (let degrees = 50; degrees <= 380; degrees += 15) await page.mouse.move(...at(degrees));
    await page.mouse.up();
    await expect(slider).toHaveAttribute("aria-valuetext", /After school/);
  });

  test("pointing at the button says welcome, and the logo has a secret", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("canvas")).toHaveCount(1);
    await page.getByRole("link", { name: "Get started" }).hover();
    await expect(page.locator(".lp-dial__period")).toHaveText("Welcome!");
    await page.mouse.move(5, 300);
    await expect(page.locator(".lp-dial__period")).toHaveText("ready when you are");
    const logo = page.getByRole("button", { name: "Synchron" });
    for (let i = 0; i < 3; i++) await logo.click();
    await expect(page.locator(".lp-mark")).toBeVisible();
  });

  test("fits a small phone without scrolling sideways", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    for (const path of ["/", "/sign-up", "/sign-in", "/forgot-password", "/privacy"]) {
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(320);
    }
  });
});

test("on a phone the ring leaves the privacy page with the top of it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: object) {
      return getContext.call(this, kind as "webgl2", { ...options, preserveDrawingBuffer: true });
    } as typeof getContext;
  });
  await page.goto("/privacy");
  const dots = () => page.locator("canvas").evaluate((el: HTMLCanvasElement) => {
    const copy = Object.assign(document.createElement("canvas"), { width: el.width, height: el.height }).getContext("2d")!;
    copy.drawImage(el, 0, 0);
    const { data } = copy.getImageData(0, 0, el.width, el.height);
    let bright = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > 70) bright++;
    return bright;
  });
  await expect.poll(dots).toBeGreaterThan(200);
  await page.evaluate(() => window.scrollTo(0, 900)); // all at once, as a link or the End key would
  await expect.poll(dots).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(dots).toBeGreaterThan(200);
});

test("draws a plain ring where there's no WebGL", async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind === "webgl2" ? null : getContext.call(this, kind as "2d", ...(rest as []));
    } as typeof getContext;
  });
  await page.goto("/");
  await expect.poll(() => progress(page), { timeout: 20_000 }).toBe(1);
  await expect(page.getByText(LEAD)).toBeVisible();
  const colours = await page.locator("canvas").evaluate((el: HTMLCanvasElement) => {
    const { data } = el.getContext("2d")!.getImageData(0, 0, el.width, el.height);
    const seen = new Set<number>();
    for (let i = 0; i < data.length; i += 4) seen.add(data[i] << 16 | data[i + 1] << 8 | data[i + 2]);
    return seen.size;
  });
  expect(colours).toBeGreaterThan(3);
});
