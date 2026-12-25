import { expect, test, type Page } from "@playwright/test";
import { portalPng } from "../src/test/portal";
import { sampleTimetable } from "../src/lib/timetable/fixtures";

/**
 * Adding a timetable, on the made-up server. The screenshots are drawn here (src/test/portal.ts), and `stage` says what the reader
 * makes of them, so nothing in this file has ever been in a real portal.
 */
test.skip(process.env.E2E_FIXTURES !== "1", "Needs the fixture server: npm run e2e:app");

const MONDAY = "at=2026-05-11T09:21";
const PHONE = { width: 390, height: 844 };
const sample = sampleTimetable();
type Issue = { weekday: number | null; slotId: string | null; field: string; message: string };
const draftOf = (week: "A" | "B", issues: Issue[] = [], said: "A" | "B" | null = week) => ({
  week: said,
  subjects: sample.subjects,
  lessons: sample.lessons.filter((l) => l.week === week).map(({ weekday, slotId, subjectId, teacher, room }) => ({ weekday, slotId, subjectId, teacher, room })),
  issues,
});
type Staged = { wait?: number; fail?: [number, string, string]; draft?: unknown };

const open = async (page: Page, query = "fixture=empty") => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") problems.push(message.text()); });
  await page.goto(`/import?${MONDAY}${query && `&${query}`}`);
  await expect(page.locator("h1").first()).toBeVisible();
  return problems;
};
const stage = (page: Page, staged: Staged) => page.evaluate((s) => { (window as unknown as { stagedImport: unknown }).stagedImport = s; }, { wait: 300, ...staged });
const choose = async (page: Page, week: "A" | "B" = "B") =>
  page.locator('input[type="file"]').first().setInputFiles({ name: "timetable.png", mimeType: "image/png", buffer: await portalPng({ week }) });
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true }).or(page.getByRole("combobox", { name, exact: true }));
const slot = (page: Page, key: string) => page.locator(`[data-key="${key}"]`);
const saved = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("synchron:fixture")!).bundle.timetable as { lessons: { week: string; weekday: number; slotId: string; subjectId: string; teacher: string | null; room: string | null }[]; subjects: { id: string; name: string; colour: number }[] } | null);
const shown = async (page: Page) => {
  await expect(title(page)).toHaveText("Check your week");
  await expect(page.locator("[data-landing]")).toHaveCount(0);
};

const DOUBTS: Issue[] = [
  { weekday: 2, slotId: "2", field: "room", message: "The room could be “113” or “118”. Check the number." },
  { weekday: 4, slotId: "3", field: "teacher", message: "This was hard to read. Check the teacher." },
];

test("a screenshot becomes a timetable, and Today knows about it", async ({ page }) => {
  const problems = await open(page);
  await stage(page, { wait: 2500, draft: draftOf("B", DOUBTS) });
  await choose(page);
  await expect(title(page)).toHaveText("Reading your week");
  await expect(page.getByRole("button", { name: "Cancel" }).first()).toBeVisible();
  await expect(title(page)).toHaveText("Check your week");
  await shown(page);
  await expect(page.locator("[data-key][data-subject]")).toHaveCount(30);

  await page.getByRole("button", { name: "Check them" }).click();
  await expect(page.getByRole("heading", { name: "Tuesday, Period 2" })).toBeVisible();
  await expect(page.getByRole("button", { name: "See it in your picture" })).toBeVisible();
  await page.getByRole("button", { name: "118", exact: true }).click();
  await expect(field(page, "Room")).toHaveValue("118");
  await page.getByRole("button", { name: "Next, 1 to check" }).click();
  await expect(page.getByRole("heading", { name: "Thursday, Period 3" })).toBeVisible();
  await page.getByRole("button", { name: "That’s right" }).click();
  await expect(page.getByRole("heading", { name: "Subjects" })).toBeVisible();

  await page.getByRole("button", { name: "Save week B" }).click();
  await expect(title(page)).toHaveText("Week B is in");
  await expect(page.getByText("Next up is Mathematics at 10:00 am, room 204.")).toBeVisible();
  expect((await saved(page))!.lessons.find((l) => l.weekday === 2 && l.slotId === "2")!.room).toBe("118");
  expect(await page.evaluate(() => localStorage.getItem("synchron:draft:new"))).toBeNull();
  await page.getByRole("link", { name: "Go to Today" }).click();
  await expect(page.locator(".focus")).toContainText("English");
  expect(problems).toEqual([]);
});

test("the close-up is of the class it says it is", async ({ page }) => {
  await open(page);
  await stage(page, { draft: draftOf("B", DOUBTS) });
  await choose(page);
  await shown(page);
  const boxes = await page.evaluate(() => JSON.parse(localStorage.getItem("synchron:draft:new")!).boxes as Record<string, { x: number; y: number; w: number; h: number }>);
  // Tuesday, period 2, as src/test/portal.ts draws it: the second column, and 10 to 11 on a scale from 7:40 to 4:15.
  const column = (1600 - 48) / 6.85;
  expect(boxes["22"].x).toBeCloseTo((48 + column) / 1600, 2);
  expect(boxes["22"].y).toBeCloseTo((72 + (140 / 515) * 773) / 845, 2);
  expect(boxes["22"].h).toBeCloseTo(((60 / 515) * 773) / 845, 2);
});

test("the second week keeps the subjects, and leaves the first alone", async ({ page }) => {
  await open(page, "fixture=only-b&week=A");
  await expect(title(page)).toHaveText("Add week A");
  await expect(page.getByText("Week B is in already.")).toBeVisible();
  const before = (await saved(page))!;
  await stage(page, { draft: draftOf("A") });
  await choose(page, "A");
  await shown(page);
  // Named and coloured once, for both weeks.
  await page.getByRole("button", { name: /^Mathematics/ }).last().click();
  await field(page, "Name").fill("Maths");
  await page.getByRole("radio", { name: "Teal" }).check();
  await expect(slot(page, "21")).toContainText("Maths");
  await page.getByRole("button", { name: "Save week A" }).click();
  await expect(title(page)).toHaveText("Both weeks are in");
  const after = (await saved(page))!;
  expect(after.lessons.filter((l) => l.week === "B")).toEqual(before.lessons.filter((l) => l.week === "B"));
  expect(after.lessons.filter((l) => l.week === "A")).toHaveLength(30);
  expect(after.subjects.find((s) => s.id === "mathematics")).toMatchObject({ name: "Maths", colour: 5 });
});

test("a week can be filled in with a mouse", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Type it in" }).click();
  await expect(title(page)).toHaveText("Fill in your week");
  await expect(page.getByRole("button", { name: "Save week B" })).toBeDisabled();
  await page.getByRole("button", { name: "English" }).click();
  await field(page, "Teacher").fill("M Ashby");
  await field(page, "Room").fill("207");
  await slot(page, "11").click();
  await slot(page, "42").click();
  await expect(slot(page, "42")).toContainText("207");

  await page.getByLabel("Add a subject").fill("des");
  await page.keyboard.press("Enter");
  // Drag down Tuesday, then take the last one out again.
  const [from, to] = [(await slot(page, "21").boundingBox())!, (await slot(page, "24").boundingBox())!];
  await page.mouse.move(from.x + 30, from.y + 30);
  await page.mouse.down();
  await page.mouse.move(to.x + 30, to.y + 30, { steps: 20 });
  await page.mouse.up();
  await expect(page.locator('.week--edit [data-key]', { hasText: "Design & Technology" })).toHaveCount(4);
  await page.keyboard.press("Control+z");
  await expect(page.locator('.week--edit [data-key]', { hasText: "Design & Technology" })).toHaveCount(0);
  await page.keyboard.press("Control+Shift+z");
  await slot(page, "24").click();
  await expect(slot(page, "24")).toContainText(/empty/);

  // With nothing in hand, a class can be dragged somewhere else.
  await page.keyboard.press("Escape");
  const [a, b] = [(await slot(page, "11").boundingBox())!, (await slot(page, "13").boundingBox())!];
  await page.mouse.move(a.x + 30, a.y + 30);
  await page.mouse.down();
  await page.mouse.move(b.x + 40, b.y + 30, { steps: 8 });
  await page.mouse.up();
  await expect(slot(page, "13")).toContainText("English");
  await expect(slot(page, "11")).toContainText(/empty/);

  await page.getByRole("button", { name: "Save week B" }).click();
  await expect(title(page)).toHaveText("Week B is in");
  await page.getByRole("link", { name: "Go to Today" }).click();
  await expect(page.locator(".day__row", { hasText: "English" })).toContainText("207");
});

test("a week can be filled in without touching the mouse", async ({ page }) => {
  await open(page, "fixture=empty&by=hand");
  await slot(page, "11").focus();
  for (const name of ["eng", "maths", "sci", "music"]) {
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
  }
  await expect(slot(page, "11")).toContainText(/English/);
  await expect(slot(page, "14")).toContainText(/Music/);
  await expect(slot(page, "15")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowUp");
  await expect(slot(page, "2HR")).toBeFocused();
  await slot(page, "12").focus();
  await page.keyboard.press("Delete");
  await expect(slot(page, "12")).toContainText(/empty/);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Monday, Period 1" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(slot(page, "11")).toBeFocused();
});

test("a saved week can be changed from Settings, and leaving halfway loses nothing", async ({ page }) => {
  await page.goto(`/settings?${MONDAY}`);
  await page.getByRole("link", { name: "Edit week A" }).click();
  await expect(title(page)).toHaveText("Edit week A");
  await slot(page, "11").click();
  await field(page, "Room").fill("999");
  await page.getByRole("button", { name: "Close" }).first().click();
  await expect(page).toHaveURL(/\/settings/);
  await page.getByRole("status").getByRole("button", { name: "Carry on" }).click();
  await expect(slot(page, "11")).toContainText("999");
  await expect(page.getByText("changes you made earlier")).toBeVisible();
  await page.getByRole("button", { name: "Save week A" }).click();
  await expect(page).toHaveURL(/\/week/);
  const timetable = (await saved(page))!;
  expect(timetable.lessons.find((l) => l.week === "A" && l.weekday === 1 && l.slotId === "1")!.room).toBe("999");
  expect(timetable.lessons).toHaveLength(60);
});

test("classes in a period the school has taken away are left alone", async ({ page }) => {
  await page.goto(`/settings?${MONDAY}`);
  await expect(title(page)).toBeVisible();
  await page.evaluate(() => {
    const db = JSON.parse(sessionStorage.getItem("synchron:fixture")!);
    for (const schedule of db.bundle.school.schedules) schedule.slots = schedule.slots.filter((s: { id: string }) => s.id !== "5");
    sessionStorage.setItem("synchron:fixture", JSON.stringify(db));
  });
  await page.goto("/import?week=A&by=hand");
  await expect(title(page)).toHaveText("Edit week A");
  await expect(slot(page, "15")).toHaveCount(0);
  await slot(page, "11").click();
  await field(page, "Room").fill("999");
  await page.getByRole("button", { name: "Save week A" }).click();
  await expect(page).toHaveURL(/\/week/);
  const { lessons } = (await saved(page))!;
  expect(lessons).toHaveLength(60);
  expect(lessons.filter((l) => l.week === "A" && l.slotId === "5")).toHaveLength(5);
  expect(lessons.find((l) => l.week === "A" && l.weekday === 1 && l.slotId === "1")!.room).toBe("999");
});

test("a new week that doesn't save stays open, just as it was", async ({ page, context }) => {
  await open(page, "fixture=only-b&by=hand&week=A");
  await expect(title(page)).toHaveText("Fill in your week");
  await slot(page, "11").click();
  await page.getByRole("option", { name: "Science" }).click();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Save week A" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "didn’t save" })).toBeVisible();
  await expect(title(page)).toHaveText("Fill in your week");
  await expect(slot(page, "11")).toContainText("Science");
  await context.setOffline(false);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(title(page)).toHaveText("Both weeks are in");
});

test("an unfinished week survives a refresh and Back, and can be thrown away", async ({ page }) => {
  await open(page);
  await stage(page, { draft: draftOf("B", DOUBTS) });
  await choose(page);
  await shown(page);
  await slot(page, "11").click();
  await field(page, "Room").fill("12");
  await page.reload();
  await expect(slot(page, "11")).toContainText("12");
  await page.getByRole("button", { name: "Check them" }).click();
  await expect(page.getByRole("button", { name: "See it in your picture" })).toBeVisible();

  await page.goBack();
  await expect(page.getByText("Week B isn’t finished")).toBeVisible();
  await page.getByRole("button", { name: "Carry on" }).click();
  await expect(slot(page, "11")).toContainText("12");
  await page.goBack();
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByText("Week B isn’t finished")).toBeHidden();
  await page.goForward();
  await expect(title(page)).toHaveText("Add your timetable");
});

test("when the picture doesn't say which week, it asks", async ({ page }) => {
  await open(page);
  await stage(page, { draft: draftOf("B", [{ weekday: null, slotId: null, field: "week", message: "The picture doesn't say if this is Week A or Week B." }], null) });
  await choose(page);
  await expect(page.getByText("The picture doesn’t say if this is Week A or Week B. This week is week B.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save week B" })).toBeVisible();
  await page.getByRole("button", { name: "Week A", exact: true }).click();
  await expect(page.getByText("The picture doesn’t say")).toBeHidden();
  await page.getByRole("button", { name: "Save week A" }).click();
  await expect(title(page)).toHaveText("Week A is in");
});

test("saving with things to check asks once, and only once", async ({ page }) => {
  await open(page);
  await stage(page, { draft: draftOf("B", DOUBTS) });
  await choose(page);
  await shown(page);
  await page.getByRole("button", { name: "Save week B" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Check them" }).click();
  await expect(page.getByRole("heading", { name: "Tuesday, Period 2" })).toBeVisible();
  await page.getByRole("button", { name: "Save week B" }).click();
  await expect(title(page)).toHaveText("Week B is in");
  await page.getByRole("button", { name: "Start it from a copy of week B" }).click();
  await expect(page.locator("[data-key][data-subject]")).toHaveCount(30);
  await page.getByRole("button", { name: "Save week A" }).click();
  await expect(title(page)).toHaveText("Both weeks are in");
});

test("how many are left is only mentioned when it matters, and none left leads to typing", async ({ page }) => {
  await open(page);
  await expect(page.getByText("OpenAI reads the picture for us, and we don’t keep it.")).toBeVisible();
  await expect(page.getByText(/left today|last screenshot/)).toBeHidden();
  const imports = async (value: object) => {
    await page.evaluate((v) => {
      const db = JSON.parse(sessionStorage.getItem("synchron:fixture")!);
      db.bundle.imports = v;
      sessionStorage.setItem("synchron:fixture", JSON.stringify(db));
      localStorage.clear();
    }, value);
    await page.reload();
    await expect(title(page)).toBeVisible();
  };
  await imports({ enabled: true, remainingToday: 1 });
  await expect(page.getByText("This is your last screenshot for today.")).toBeVisible();
  await imports({ enabled: true, remainingToday: 0 });
  await expect(page.getByText("That’s all your screenshots for today.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose a screenshot" })).toHaveCount(0);
  await imports({ enabled: false, remainingToday: 5 });
  await expect(page.getByText("Reading screenshots is switched off")).toBeVisible();
  await page.getByRole("button", { name: "Type it in" }).click();
  await expect(title(page)).toHaveText("Fill in your week");
});

test("checking works from the keyboard alone", async ({ page }) => {
  await open(page);
  await stage(page, { draft: draftOf("B", DOUBTS) });
  await choose(page);
  await shown(page);
  await page.getByRole("button", { name: "Check them" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "That’s right" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Thursday, Period 3" })).toBeVisible();
  await expect(page.getByRole("button", { name: "That’s right" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(slot(page, "43")).toBeFocused();
  // Move it: pick it up, go somewhere else, put it down.
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Move", exact: true }).press("Enter");
  await expect(slot(page, "43")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expect(slot(page, "33")).toContainText("Textiles Technology");
  await expect(slot(page, "43")).toContainText("PDHPE");
});

for (const [name, fail, heading, next] of [
  ["isn't a timetable", [422, "not_a_timetable", "That doesn't look like a timetable. Open the weekly view in your school's portal and take a screenshot of the whole week."], "That doesn’t look like a timetable", "Choose another picture"],
  ["can't be read", [422, "unreadable_image", "We couldn't read that one. A full, sharp screenshot from a computer works best."], "We couldn’t read that one", "Choose another picture"],
  ["is too big for the server", [413, "too_large", "That picture is too big. Crop it to the timetable or take a screenshot."], "That picture is too big", "Choose another picture"],
  ["is one too many today", [429, "rate_limited", "That's all your imports for today. Try again tomorrow, or add your classes by hand."], "That’s all your imports for today", "Type it in"],
  ["comes when importing's off", [503, "imports_paused", "Importing is having a rest until next month. You can add your classes by hand."], "Importing is having a rest until next month", "Type it in"],
  ["comes when the reader's down", [503, "unavailable", "We couldn't read it just now. It hasn't used up an import, so try again in a minute."], "We couldn’t read it just now", "Try again"],
  ["is sent after signing out", [401, "unauthenticated", "You're signed out. Sign in to keep going."], "You’re signed out", "Sign in"],
] as [string, [number, string, string], string, string][]) {
  test(`a picture that ${name} says so, and what to do`, async ({ page }) => {
    await open(page);
    await stage(page, { fail });
    await choose(page);
    await expect(title(page)).toHaveText(heading);
    await expect(page.getByRole("button", { name: next })).toBeVisible();
    await expect(page.getByAltText("Your picture of the timetable")).toBeVisible();
  });
}

test("trying again is one press, with the same picture", async ({ page }) => {
  await open(page);
  await stage(page, { fail: [503, "unavailable", "We couldn't read it just now. Try again in a minute."] });
  await choose(page);
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await stage(page, { draft: draftOf("B") });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(title(page)).toHaveText("Check your week");
});

test("losing the connection keeps the picture, and it carries on when it's back", async ({ page, context }) => {
  await open(page);
  await context.setOffline(true);
  await choose(page);
  await expect(title(page)).toHaveText("Can’t reach Synchron");
  await stage(page, { draft: draftOf("B") });
  await context.setOffline(false);
  await expect(title(page)).toHaveText("Check your week");

  await shown(page);
  await context.setOffline(true);
  await page.getByRole("button", { name: "Save week B" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "didn’t save" })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(title(page)).toHaveText("Week B is in");
});

test("a refresh while it's reading keeps the picture, and cancelling goes back", async ({ page }) => {
  await open(page);
  await stage(page, { wait: 20_000 });
  await choose(page);
  await expect(title(page)).toHaveText("Reading your week");
  await page.waitForTimeout(400);
  await page.reload();
  await expect(title(page)).toHaveText("This one hasn’t been read yet");
  await stage(page, { wait: 20_000 });
  await page.getByRole("button", { name: "Read it", exact: true }).click();
  await expect(title(page)).toHaveText("Reading your week");
  await page.getByRole("button", { name: "Cancel" }).last().click();
  await expect(title(page)).toHaveText("Add your timetable");
  await expect(page.locator(".dots")).toHaveCount(0);
});

test("pictures can be pasted or dropped, and anything else is turned away kindly", async ({ page }) => {
  await open(page);
  await stage(page, { draft: draftOf("B") });
  const send = (kind: "paste" | "drop", type: string, bytes: number[]) =>
    page.evaluate(([event, mime, data]) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(data as number[])], "thing", { type: mime as string }));
      window.dispatchEvent(event === "paste" ? new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }) : new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
    }, [kind, type, bytes] as const);
  await send("drop", "application/pdf", [...Buffer.from("%PDF-1.7 hello")]);
  await expect(page.getByRole("alert").filter({ hasText: "That’s a PDF." })).toBeVisible();
  await send("paste", "text/plain", [...Buffer.from("hello")]);
  await expect(page.getByRole("alert").filter({ hasText: "That isn’t a picture." })).toBeVisible();
  await send("paste", "image/png", [...(await portalPng({ width: 900, height: 480 }))]);
  await expect(title(page)).toHaveText("Check your week");
});

test("with reduced motion the picture just gives way to the week", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await stage(page, { wait: 900, draft: draftOf("B") });
  await choose(page);
  await expect(page.getByAltText("Your picture of the timetable")).toBeVisible();
  await expect(page.locator(".dots")).toHaveCount(0);
  await expect(page.locator("[data-key][data-subject]")).toHaveCount(30);
});

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  test("checking goes from day to day in one sheet", async ({ page }) => {
    await open(page);
    await stage(page, { draft: draftOf("B", DOUBTS) });
    await choose(page);
    await shown(page);
    await page.getByRole("button", { name: "2 to check" }).tap();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("heading", { name: "Tuesday, Period 2" })).toBeVisible();
    await sheet.getByRole("button", { name: "113", exact: true }).tap();
    await sheet.getByRole("button", { name: "Next, 1 to check" }).tap();
    await expect(sheet.getByRole("heading", { name: "Thursday, Period 3" })).toBeVisible();
    await sheet.getByRole("button", { name: "That’s right" }).tap();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("tab", { name: "Thursday" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("button", { name: "Save week B" }).tap();
    await expect(title(page)).toHaveText("Week B is in");
  });

  test("a week can be filled in with a thumb, and scrolling never paints", async ({ page }) => {
    await open(page, "fixture=empty&by=hand");
    await page.getByRole("button", { name: "Add English" }).tap();
    const sheet = page.getByRole("dialog", { name: "English" });
    await sheet.getByLabel("Room").fill("207");
    await sheet.getByRole("button", { name: "Put it in the week" }).tap();
    await expect(sheet).toBeHidden();
    await slot(page, "11").tap();
    await expect(slot(page, "11")).toContainText("207");

    // A finger dragged up the page scrolls it and leaves the week alone.
    const touch = await page.context().newCDPSession(page);
    const at = (y: number) => [{ x: 220, y }];
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(560) });
    for (let y = 540; y > 320; y -= 20) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(y) });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(300);
    await expect(page.locator("[data-key]", { hasText: "English" })).toHaveCount(1);

    await page.getByRole("tab", { name: "Wednesday" }).tap();
    await expect(slot(page, "31")).toBeInViewport();
    await slot(page, "31").tap();
    await page.getByRole("button", { name: "Put it down" }).tap();
    await page.getByRole("button", { name: "Save week B" }).tap();
    await expect(title(page)).toHaveText("Week B is in");
    expect((await saved(page))!.lessons).toHaveLength(2);
  });

  test("nothing is wider than the screen, down to 320", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    for (const query of ["fixture=empty", "fixture=empty&by=hand", "fixture=long&week=B&by=hand"]) {
      await open(page, query);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), query).toBe(320);
    }
  });
});
