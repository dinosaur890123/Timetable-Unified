import { expect, test, type Page } from "@playwright/test";

/** What a student does with the app, on the made-up server. `?at=` sets the clock and `?fixture=` picks who's signed in. */
test.skip(process.env.E2E_FIXTURES !== "1", "Needs the fixture server: npm run e2e:app");

const PHONE = { width: 390, height: 844 };
const MONDAY = "at=2026-05-11T09:21";

const open = async (page: Page, path: string) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") problems.push(message.text()); });
  await page.goto(path);
  await expect(page.locator("h1").first()).toBeVisible();
  return problems;
};
const ring = (page: Page) => page.getByRole("slider", { name: "Time of day" });
const focus = (page: Page) => page.locator(".focus");

test("Today answers where, how long and what's next", async ({ page }) => {
  const problems = await open(page, `/today?${MONDAY}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Monday");
  await expect(focus(page)).toContainText("English");
  await expect(page.locator("[data-countdown]")).toHaveText(/^3[34]:\d\d$/);
  await expect(focus(page)).toContainText("until 9:55, room 207");
  await expect(page.locator('[aria-current="time"]')).toContainText("English");
  await expect(page.locator(".day__row")).toHaveCount(5);
  const before = await page.locator("[data-countdown]").textContent();
  await expect(page.locator("[data-countdown]")).not.toHaveText(before!);
  expect(problems).toEqual([]);
});

test("the bell moves everything on by itself", async ({ page }) => {
  await open(page, "/today?at=2026-05-11T09:54:56");
  await expect(focus(page)).toContainText("until 9:55");
  await expect(focus(page)).toContainText("starts 10:00");
  await expect(page.locator(".focus__big")).toContainText("204");
});

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  test("the next class is in sight without scrolling, at any time of day", async ({ page }) => {
    for (const [at, next] of [["09:21", "Mathematics"], ["11:05", "Science"], ["13:30", "Textiles Technology"], ["14:10", "Textiles Technology"]]) {
      await open(page, `/today?at=2026-05-11T${at}`);
      const row = page.locator(".day__row", { hasText: next });
      const box = (await row.boundingBox())!;
      const tabs = (await page.locator(".tabs").boundingBox())!;
      expect(box.y + box.height, `${next} at ${at}`).toBeLessThanOrEqual(tabs.y);
    }
  });

  test("the week swipes from day to day and on into the next week", async ({ page }) => {
    await open(page, "/week?at=2026-05-15T09:21");
    await expect(page.getByRole("tab", { name: "Friday" })).toHaveAttribute("aria-selected", "true");
    await page.locator("#day-pages").evaluate((el) => el.scrollBy({ left: el.clientWidth }));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Week A");
    await expect(page.getByRole("tab", { name: "Monday" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("radio", { name: "Week B" }).check();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Week B");
    await expect(page.getByRole("tabpanel", { name: "Monday, week B" })).toBeInViewport({ ratio: 0.5 });
  });

  test("nothing is wider than the screen, down to 320", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    for (const path of ["/today", "/week", "/tasks", "/settings"]) {
      await open(page, `${path}?${MONDAY}&fixture=long`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(320);
    }
  });
});

test("the ring moves through the day and comes back to now", async ({ page }) => {
  await open(page, `/today?${MONDAY}`);
  const box = (await page.locator(".dial").boundingBox())!;
  const at = (degrees: number) => {
    const reach = box.width / 2 / 1.144;
    const angle = (degrees * Math.PI) / 180;
    return [box.x + box.width / 2 + Math.sin(angle) * reach, box.y + box.height / 2 - Math.cos(angle) * reach] as const;
  };
  await page.mouse.move(...at(33));
  await page.mouse.down();
  await page.mouse.move(...at(108), { steps: 5 });
  await page.mouse.move(...at(180), { steps: 5 });
  await expect(focus(page)).toContainText("Science");
  await expect(page.locator('[aria-current="time"]')).toContainText("Science");
  await page.mouse.up();
  await expect(focus(page)).toContainText("until 9:55");
  await expect(page.locator('[aria-current="time"]')).toContainText("English");

  await ring(page).focus();
  await page.keyboard.press("PageDown");
  await page.keyboard.press("PageUp");
  await page.keyboard.press("PageUp");
  await expect(ring(page)).toHaveAttribute("aria-valuetext", "10:00 am, Mathematics, room 204");
  await page.keyboard.press("Escape");
  await expect(ring(page)).toHaveAttribute("aria-valuetext", /^9:2\d am, English, room 207, \d+ min left$/);
});

test("other days are one press away, by hand or by keyboard", async ({ page }) => {
  await open(page, "/today?at=2026-05-15T09:21");
  await page.getByRole("button", { name: "Next day" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Monday");
  await expect(page.getByText("18 May, week 5A")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tuesday");
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Friday");
});

for (const [name, query, title, says] of [
  ["the summer holidays", "at=2026-12-25T10:00", "Summer holidays", "First day back"],
  ["a weekend", "at=2026-05-16T10:00", "Saturday", "18 May, week 5A"],
  ["a public holiday", "at=2026-06-08T10:00", "King’s Birthday", "Tomorrow"],
  ["Friday afternoon", "at=2026-05-15T15:40", "Enjoy the weekend", "Monday"],
  ["different bells", `${MONDAY}&fixture=altered`, "Monday", "The bells are different."],
  ["a week that isn't here yet", `${MONDAY}&fixture=only-a`, "Monday", "Week B isn’t here yet"],
  ["no timetable", `${MONDAY}&fixture=empty`, "Monday", "Add your timetable"],
  ["last year's timetable", "at=2026-12-25T10:00&fixture=last-year", "Summer holidays", "Add 2027"],
]) {
  test(`Today makes sense of ${name}`, async ({ page }) => {
    const problems = await open(page, `/today?${query}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.locator(".today__day")).toContainText(says);
    expect(problems).toEqual([]);
  });
}

test("a week shows its lessons, and a subject opens", async ({ page }) => {
  await open(page, `/week?${MONDAY}`);
  await expect(page.locator(".week__block")).toHaveCount(25);
  await page.getByRole("button", { name: /^Mathematics.*Tuesday/ }).click();
  const sheet = page.getByRole("dialog", { name: "Mathematics" });
  await expect(sheet).toContainText("T Quill");
  await expect(sheet).toContainText("Today at 10:00 am, room 204");
  await sheet.getByRole("button", { name: "Name and colour" }).click();
  await sheet.getByLabel("Name").fill("Maths");
  await sheet.getByRole("radio", { name: "Teal" }).check();
  await sheet.getByRole("button", { name: "Save" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: /^Maths.*Tuesday/ })).toHaveAttribute("data-subject", "5");
  await page.getByRole("radio", { name: "Week A" }).check();
  await expect(page.getByText("Next week, 18 to 22 May")).toBeVisible();
});

test("a task can be added in plain words, finished, undone, changed and deleted", async ({ page }) => {
  await open(page, `/tasks?${MONDAY}`);
  const box = page.getByLabel("New task");
  await box.fill("maths worksheet fri");
  await expect(page.getByRole("button", { name: "Subject: Mathematics" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Due Friday, Period 5" })).toBeVisible();
  await box.press("Enter");
  await expect(box).toHaveValue("");
  const mine = page.getByRole("checkbox", { name: "Done: Worksheet" });
  await expect(mine).toBeVisible();

  await mine.check();
  await expect(page.getByRole("button", { name: "Edit Worksheet" })).toBeHidden();
  await page.getByRole("status").getByRole("button", { name: "Undo" }).last().click();
  await expect(mine).not.toBeChecked();

  await page.getByRole("button", { name: "Edit Worksheet" }).click();
  await page.getByLabel("Task", { exact: true }).fill("Worksheet 12");
  await page.getByLabel("Notes").fill("Both sides");
  await page.getByRole("button", { name: "Save" }).click();
  await page.reload();
  await expect(page.getByText("Both sides")).toBeVisible();

  await page.getByRole("button", { name: "Edit Worksheet 12" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Worksheet 12")).toBeHidden();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Worksheet 12")).toBeVisible();
});

test("what was meant can be corrected before adding", async ({ page }) => {
  await open(page, `/tasks?${MONDAY}`);
  await page.getByLabel("New task").fill("english muffins fri");
  await page.getByRole("button", { name: "Subject: English" }).click();
  await page.getByRole("menuitemradio", { name: "No subject" }).click();
  await page.getByRole("button", { name: /^Due Friday/ }).click();
  await page.getByRole("button", { name: /^Tomorrow/ }).click();
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByRole("checkbox", { name: "Done: English muffins" })).toBeVisible();
});

test("finishing the last task lights all five", async ({ page }) => {
  await open(page, `/tasks?${MONDAY}&fixture=empty`);
  await expect(page.getByText("Nothing to do")).toBeVisible();
  await page.getByLabel("New task").fill("return form");
  await page.keyboard.press("Enter");
  await page.getByRole("checkbox", { name: "Done: Return form" }).check();
  await expect(page.getByText("That’s everything")).toBeVisible();
  await expect(page.locator(".alldone--lit")).toBeVisible();
});

test("search answers a question, finds a room, and adds a task", async ({ page }) => {
  await open(page, `/week?${MONDAY}`);
  await page.keyboard.press("Control+k");
  const box = page.getByRole("combobox", { name: "Search" });
  await box.fill("what’s on thursday");
  await expect(page.getByRole("option").first()).toContainText("Science");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/today/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Thursday");

  await page.keyboard.press("Control+k");
  await box.fill("204");
  await expect(page.getByRole("option").first()).toContainText("Mathematics");
  await box.fill("add task science poster tue");
  await expect(page.getByRole("option", { name: /Poster/ })).toContainText("Science, Tomorrow");
  await box.press("End");
  await page.getByRole("option", { name: /Poster/ }).click();
  await expect(page.getByRole("status")).toContainText("Added for tomorrow");
});

test("settings apply at once and last", async ({ page }) => {
  await open(page, `/settings?${MONDAY}`);
  await page.getByRole("radio", { name: "Light" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("radio", { name: "Moss" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "moss");
  await page.getByRole("switch", { name: "24-hour time" }).check();
  await expect(page.getByText("Period 5 starts at 14:20")).toBeVisible();
  await page.getByRole("switch", { name: "Swap weeks A and B" }).check();
  await expect(page.getByText("This week is showing as week A")).toBeVisible();
  await page.getByLabel("Name").fill("Immy");
  await page.getByLabel("Name").press("Enter");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("button", { name: /^Your account: Immy/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Replace week A" })).toHaveAttribute("href", "/import?week=A");
});

test("deleting an account takes typing it out", async ({ page }) => {
  await open(page, `/settings?${MONDAY}`);
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Delete your account?" });
  await expect(dialog.getByRole("button", { name: "Delete account" })).toBeDisabled();
  await dialog.getByLabel(/Type/).fill("delete");
  await dialog.getByRole("button", { name: "Delete account" }).click();
  await expect(page).toHaveURL("/");
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("synchron:")))).toEqual([]);
});

test("it works offline, says so, and catches up", async ({ page, context }) => {
  await open(page, `/tasks?${MONDAY}`);
  await context.setOffline(true);
  await page.getByLabel("New task").fill("history sources");
  await page.keyboard.press("Enter");
  await expect(page.getByText("History sources")).toBeVisible();
  await expect(page.locator(".side")).toContainText("Offline. 1 change will send when you’re back.");
  await context.setOffline(false);
  await expect(page.locator(".side")).not.toContainText("Offline");
  const saved = () => page.evaluate(() => JSON.parse(sessionStorage.getItem("synchron:fixture")!).bundle.tasks.map((t: { title: string }) => t.title));
  await expect.poll(saved).toContain("History sources");
});

test("someone new says who they are and goes on to their timetable", async ({ page }) => {
  await open(page, "/today?fixture=new").catch(() => {});
  await expect(page).toHaveURL(/\/welcome/);
  await expect(page.getByRole("radio", { name: "Year 9" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Year 10" })).toBeDisabled();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Type a name")).toBeVisible();
  await page.getByLabel("What should we call you?").fill("Tess");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/import/);
});

test("announcements can be read and put away, and admins have a way in", async ({ page }) => {
  await open(page, `/today?${MONDAY}&fixture=admin`);
  await expect(page.getByText("Sport is on the lower oval today.")).toBeVisible();
  await page.getByRole("button", { name: /Dismiss “Sport/ }).click();
  await expect(page.getByText("Sport is on the lower oval today.")).toBeHidden();
  await expect(page.getByRole("link", { name: "Admin" })).toHaveAttribute("href", "/admin");
});

test("keyboard shortcuts work and can be turned off", async ({ page }) => {
  await open(page, `/today?${MONDAY}`);
  await page.keyboard.press("w");
  await expect(page).toHaveURL(/\/week/);
  await page.keyboard.press("n");
  await expect(page.getByRole("dialog", { name: "New task" })).toBeVisible();
  await page.keyboard.type("twk");
  await expect(page.getByLabel("New task").last()).toHaveValue("twk");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "New task" })).toBeHidden();
  await page.keyboard.press("?");
  await page.getByRole("switch", { name: "Single-key shortcuts" }).uncheck();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.keyboard.press("t");
  await expect(page).toHaveURL(/\/week/);
});

test("nothing shifts as a page arrives, from nothing or from the saved copy", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { shift: number }).shift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) (window as unknown as { shift: number }).shift += (entry as unknown as { value: number }).value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  for (const path of ["/today", "/week", "/tasks", "/settings"]) {
    for (const visit of ["first", "again"]) {
      await open(page, `${path}?${MONDAY}`);
      await page.waitForTimeout(900);
      expect(await page.evaluate(() => (window as unknown as { shift: number }).shift), `${path}, ${visit}`).toBeLessThan(0.001);
    }
    await page.evaluate(() => localStorage.clear());
  }
});

test("with reduced motion the ring is still and everything's still there", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, `/today?${MONDAY}`);
  await page.waitForTimeout(800);
  await expect(page.locator(".dial canvas")).toHaveCount(0);
  await expect(page.locator(".dial__still")).toBeVisible();
  await expect(focus(page)).toContainText("English");
});

test("changing year group keeps both weeks, and can be undone", async ({ page }) => {
  const problems = await open(page, `/settings?${MONDAY}&fixture=year-10`);
  const year = page.getByRole("combobox", { name: "Year" });
  await expect(year).toHaveValue("9");
  await expect(year.getByRole("option", { name: "Year 11 (not yet)" })).toBeDisabled();
  await year.selectOption("10");
  await expect(page.getByRole("status").filter({ hasText: "You’re in Year 10. 10 classes are in a period Year 10 doesn’t have, so they’re hidden." })).toBeVisible();
  await expect(page.getByText("25 classes")).toHaveCount(2);
  await page.reload();
  await expect(year).toHaveValue("10");
  await expect(page.getByText("25 classes")).toHaveCount(2);
  await year.selectOption("9");
  await expect(page.getByText("30 classes")).toHaveCount(2);
  await page.getByRole("button", { name: "Undo" }).last().click();
  await expect(year).toHaveValue("10");
  expect(problems).toEqual([]);
});

test("a new school year asks which year they're in, once", async ({ page }) => {
  await open(page, "/today?at=2027-02-03T08:00&fixture=year-10");
  const question = page.getByText("Which year are you in for 2027?");
  await expect(question).toBeVisible();
  await page.getByRole("button", { name: "Year 10", exact: true }).click();
  await expect(question).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(question).toHaveCount(0);
  await expect(page.locator(".today__day")).not.toContainText("isn’t here yet");
});
