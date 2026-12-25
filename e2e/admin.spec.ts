import { expect, test as base, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { sghs } from "../src/lib/schools/sghs";
import type { SchoolData } from "../src/lib/timetable/types";

/** What admins do, on the real server, and what their students see because of it. scripts/seed.ts makes the people. */

type Who = "owner" | "admin" | "student";

type Cookies = Awaited<ReturnType<BrowserContext["cookies"]>>;
/** Everyone signs in once and stays signed in, like people do. Signing in over and over is what the server's limits are there to stop. */
const signedIn = new Map<Who, Cookies>();

/** Someone in a browser of their own. */
const as = async (browser: Browser, who: Who, options: Parameters<Browser["newContext"]>[0] = {}): Promise<Page> => {
  const { baseURL = "" } = base.info().project.use;
  const context = await browser.newContext(options);
  const cookies = signedIn.get(who);
  if (cookies) await context.addCookies(cookies);
  else {
    const reply = await context.request.post("/api/auth/sign-in/email", { data: { email: `${who}@example.com`, password: "password" }, headers: { origin: baseURL } });
    expect(reply.status()).toBe(200);
    signedIn.set(who, await context.cookies());
  }
  return context.newPage();
};

const test = base.extend<{ admin: Page; student: Page }>({
  admin: async ({ browser }, provide) => {
    const page = await as(browser, "admin");
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await provide(page);
    expect(problems).toEqual([]);
    await page.context().close();
  },
  student: async ({ browser }, provide) => {
    const page = await as(browser, "student");
    await provide(page);
    await page.context().close();
  },
});
test.skip(process.env.E2E_ADMIN !== "1", "Needs a seeded server: npm run e2e:admin");

/** The first full week back in 2027, which the made-up timetables are for. */
const MONDAY = "2027-02-08";
const at = (time: string, date = MONDAY) => `at=${date}T${time}`;

const put = async (page: Page, school: SchoolData) => {
  const { baseURL = "" } = base.info().project.use;
  const reply = await page.request.put("/api/admin/school", { data: { school }, headers: { origin: baseURL } });
  expect(reply.status()).toBe(200);
};
const bar = (page: Page) => page.getByRole("region", { name: "Changes not saved" });
const dialog = (page: Page) => page.locator("dialog[open]");
const save = async (page: Page) => {
  await dialog(page).getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("Saved for everyone")).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
};

test.beforeEach(async ({ admin }) => put(admin, sghs.defaults));

test("the overview says how things are", async ({ admin }) => {
  await admin.goto(`/admin?${at("09:20")}`);
  await expect(admin.getByRole("heading", { level: 1 })).toHaveText(/thing|well/i);
  await expect(admin.getByText("This week is showing as week A.")).toBeVisible();
  await expect(admin.getByRole("slider", { name: "Day" })).toHaveAttribute("aria-valuetext", /^Today: 96 active|^Today: \d+ active/);
  await admin.getByRole("slider", { name: "Day" }).press("ArrowLeft");
  await expect(admin.getByRole("slider", { name: "Day" })).toHaveAttribute("aria-valuetext", /138 active/);
  await admin.getByRole("button", { name: "Show as a table" }).click();
  await expect(admin.getByRole("row")).toHaveCount(15);
});

test("changing a bell changes a student's day", async ({ admin, student }) => {
  await student.goto(`/today?${at("09:20")}`);
  await expect(student.locator(".focus")).toContainText("until 9:55");

  await admin.goto(`/admin/bells?${at("09:20")}`);
  await admin.getByRole("link", { name: /Year 9/ }).click();
  await admin.getByLabel("Period 1 ends").fill("10:05");
  await expect(admin.getByText("Period 2 starts before Period 1 ends.", { exact: true })).toBeVisible();
  await expect(bar(admin)).toContainText("1 thing to fix first");
  await expect(bar(admin).getByRole("button", { name: /^Review/ })).toHaveCount(0);

  await admin.getByLabel("Period 1 ends").fill("09:50");
  await bar(admin).getByRole("button", { name: "Review and save" }).click();
  await expect(dialog(admin)).toContainText("Period 1 is 8:55 to 9:50 am, instead of 8:55 to 9:55 am");
  await expect(dialog(admin)).toContainText("This changes today, and students are using it right now.");
  await save(admin);

  await student.reload();
  await expect(student.locator(".focus")).toContainText("until 9:50");

  await admin.getByRole("button", { name: "Undo" }).click();
  await expect(admin.getByText("Put back how it was")).toBeVisible();
  await student.reload();
  await expect(student.locator(".focus")).toContainText("until 9:55");

  await admin.goto("/admin/log");
  await expect(admin.getByText("Year 9’s bells: Period 1 is 8:55 to 9:50 am, instead of 8:55 to 9:55 am").first()).toBeVisible();
});

test("tomorrow finishes early", async ({ admin, student }) => {
  await admin.goto(`/admin/bells?${at("10:00")}`);
  await admin.getByRole("button", { name: "Early finish" }).click();
  await expect(dialog(admin)).toContainText("Tuesday 9 February");
  await dialog(admin).getByLabel("Last bell").fill("13:20");
  await dialog(admin).getByRole("radio", { name: /It just stops early/ }).check();
  await dialog(admin).getByRole("button", { name: "Continue" }).click();
  await expect(dialog(admin)).toContainText("Early finish: 8:55 am to 1:20 pm, instead of 8:55 am to 3:20 pm");
  await save(admin);
  await expect(admin.getByRole("button", { name: /9 Feb.*Early finish/ })).toBeVisible();

  await student.goto(`/today?${at("08:00", "2027-02-09")}`);
  await expect(student.locator("main")).toContainText("Early finish");
  await expect(student.locator(".day__row")).toHaveCount(4);
  await student.goto(`/today?${at("12:30", "2027-02-09")}`);
  await expect(student.locator(".focus")).toContainText("until 1:20");
});

test("a day off, and a day with bells of its own", async ({ admin, student }) => {
  await admin.goto(`/admin/bells?${at("10:00")}`);
  await admin.getByRole("button", { name: "Add a day" }).click();
  await dialog(admin).getByLabel("Which day").fill("2027-02-10");
  await dialog(admin).getByRole("button", { name: "Add" }).click();
  await expect(dialog(admin).getByText("Say what it is.")).toBeVisible();
  await dialog(admin).getByLabel("Why").fill("Staff development day");
  await dialog(admin).getByRole("button", { name: "Add" }).click();

  await admin.getByRole("button", { name: "Add a day" }).click();
  await dialog(admin).getByRole("radio", { name: "Other bells" }).check();
  await dialog(admin).getByLabel("Which day").fill("2027-02-11");
  await dialog(admin).getByLabel("What’s on").fill("Swimming carnival");
  await dialog(admin).getByRole("button", { name: "Set the times" }).click();
  await expect(admin.getByRole("heading", { level: 1 })).toHaveText("Swimming carnival");
  await admin.getByRole("button", { name: "More for Period 5" }).click();
  await admin.getByRole("menuitem", { name: "Remove" }).click();
  await bar(admin).getByRole("button", { name: "Review and save" }).click();
  await expect(dialog(admin)).toContainText("No school: Staff development day");
  await expect(dialog(admin)).toContainText("Swimming carnival: 8:55 am to 2:20 pm, instead of 8:55 am to 3:20 pm");
  await save(admin);

  await student.goto(`/today?${at("09:00", "2027-02-10")}`);
  await expect(student.locator("main")).toContainText("Staff development day");
});

test("the week letter can be put right", async ({ admin, student }) => {
  await student.goto(`/today?${at("09:20")}`);
  await expect(student.locator("main")).toContainText(/week 3A/i);
  await admin.goto(`/admin/bells?${at("09:20")}`);
  await expect(admin.getByRole("heading", { name: "This is week 3A" })).toBeVisible();
  await admin.getByRole("button", { name: "No, it’s a B week" }).click();
  await expect(admin.getByRole("heading", { name: "This is week 3B" })).toBeVisible();
  await bar(admin).getByRole("button", { name: "Review and save" }).click();
  await expect(dialog(admin)).toContainText("A and B weeks swap over, so it starts on week A");
  await expect(dialog(admin)).toContainText(/students have already swapped weeks/);
  await save(admin);
  await student.reload();
  await expect(student.locator("main")).toContainText(/week 3B/i);
  await admin.goto(`/admin?${at("09:20")}`);
  await expect(admin.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(admin.getByText("This week is showing as")).toHaveCount(0);
});

test("opening Year 10", async ({ admin }) => {
  await admin.goto(`/admin/bells?${at("16:00")}`);
  await expect(admin.getByText("Years 7, 8, 10, 11 and 12 have no bells yet")).toBeVisible();
  await admin.getByRole("button", { name: "Open another year" }).click();
  await dialog(admin).getByRole("button", { name: "Set the times" }).click();
  await expect(admin.getByRole("heading", { level: 1 })).toHaveText("Year 10");
  await admin.getByLabel("Period 1 starts").fill("08:50");
  await bar(admin).getByRole("button", { name: "Review and save" }).click();
  await expect(dialog(admin)).toContainText("Year 10 opens, so those students can sign up");
  await save(admin);
  const { school } = (await (await admin.request.get("/api/admin/school")).json()) as { school: SchoolData };
  expect(school.schedules.map((s) => [s.name, s.yearGroups, s.slots[1].start])).toEqual([["Year 9", [9], "08:55"], ["Year 10", [10], "08:50"]]);
});

test("taking out a period people have says who loses it", async ({ admin }) => {
  await admin.goto(`/admin/bells/sghs-year-9?${at("16:00")}`);
  await admin.getByRole("button", { name: "More for Period 6" }).click();
  await admin.getByRole("menuitem", { name: "Remove" }).click();
  await expect(admin.getByText(/\d+ students have a class in Period 6 \(code 6\)/)).toBeVisible();
  await bar(admin).getByRole("button", { name: "Review and save" }).click();
  await expect(dialog(admin).getByRole("button", { name: "Save anyway" })).toBeVisible();
  await dialog(admin).getByRole("button", { name: "Keep editing" }).click();
  await admin.getByRole("button", { name: "Put Period 6 back" }).click();
  await expect(bar(admin)).toHaveCount(0);
});

test("two admins at once don't undo each other", async ({ admin, browser }) => {
  const owner = await as(browser, "owner");
  for (const page of [admin, owner]) {
    await page.goto(`/admin/bells/sghs-year-9?${at("16:00")}`);
    await expect(page.getByLabel("Period 1 ends")).toBeVisible();
  }
  const change = async (page: Page, period: string, end: string) => {
    await page.getByLabel(`${period} ends`).fill(end);
    await bar(page).getByRole("button", { name: "Review and save" }).click();
  };
  await change(owner, "Period 3", "12:15");
  await save(owner);

  await change(admin, "Period 1", "09:50");
  await dialog(admin).getByRole("button", { name: "Save for everyone" }).click();
  await expect(dialog(admin).getByRole("heading", { name: "Someone else saved first" })).toBeVisible();
  await expect(dialog(admin)).toContainText("Period 3 is 11:20 am to 12:15 pm, instead of 11:20 am to 12:20 pm");
  await save(admin);
  const { school } = (await (await admin.request.get("/api/admin/school")).json()) as { school: SchoolData };
  const ends = Object.fromEntries(school.schedules[0].slots.map((s) => [s.id, s.end]));
  expect([ends["1"], ends["3"]]).toEqual(["09:50", "12:15"]);

  // The same period, changed by both. Theirs isn't lost without a word.
  await change(owner, "Period 5", "15:10");
  await dialog(owner).getByRole("button", { name: "Save for everyone" }).click();
  await expect(dialog(owner).getByRole("heading", { name: "Someone else saved first" })).toBeVisible();
  await dialog(owner).getByRole("button", { name: "Save for everyone" }).click();
  await expect(owner.getByText("Saved for everyone")).toBeVisible();
  await change(admin, "Period 5", "15:15");
  await dialog(admin).getByRole("button", { name: "Save for everyone" }).click();
  await expect(dialog(admin)).toContainText("You both changed the “Year 9” bells");
  await owner.context().close();
});

test("unsaved changes are kept while you look around, and closing the tab asks", async ({ admin }) => {
  await admin.goto(`/admin/bells/sghs-year-9?${at("16:00")}`);
  await admin.getByLabel("Period 1 ends").fill("09:50");
  await admin.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Week" }).click();
  await expect(admin.getByText("Your bells and dates aren’t saved")).toBeVisible();
  await admin.getByRole("button", { name: "Go back" }).click();
  await expect(bar(admin)).toContainText("1 change not saved");
  const asked = admin.waitForEvent("dialog");
  void admin.reload().catch(() => {});
  const question = await asked;
  expect(question.type()).toBe("beforeunload");
  await question.accept();
});

test("finding someone and turning them off signs them out", async ({ admin, student }) => {
  await student.goto("/today");
  await expect(student.getByRole("heading", { level: 1 })).toBeVisible();
  await admin.goto("/admin/people");
  await expect(admin.getByText(/of 242|people have signed up/).first()).toBeVisible();
  await admin.getByRole("button", { name: "Show more" }).click();
  await expect(admin.getByText(/^60 of/)).toBeVisible();
  await admin.getByRole("searchbox").fill("student@");
  await admin.getByRole("button", { name: /student@example.com/ }).click();
  await dialog(admin).getByRole("button", { name: "Turn off" }).click();
  await dialog(admin).last().getByRole("button", { name: "Turn off" }).click();
  await expect(admin.getByText("Priya is signed out and can’t get back in")).toBeVisible();
  expect((await student.request.get("/api/bundle")).status()).toBe(401);
  signedIn.delete("student");
  await dialog(admin).getByRole("button", { name: "Turn back on" }).click();
  await expect(admin.getByText("Priya can sign in again")).toBeVisible();
});

test("owners and yourself can't be changed, and it says why", async ({ admin }) => {
  await admin.goto("/admin/people?show=admins");
  await admin.getByRole("button", { name: /owner@example.com/ }).click();
  await expect(dialog(admin)).toContainText("ADMIN_EMAILS");
  await expect(dialog(admin).getByRole("button", { name: /Delete|Turn off|Take away/ })).toHaveCount(0);
  await dialog(admin).getByRole("button", { name: "Close" }).click();
  await admin.getByRole("button", { name: /\(you\)/ }).click();
  await expect(dialog(admin)).toContainText("This is you");
});

test("deleting someone takes typing it out", async ({ admin }) => {
  await admin.goto("/admin/people?show=unconfirmed");
  const someone = admin.getByRole("list", { name: "People" }).getByRole("button").first();
  const email = (await someone.textContent())!.match(/[\w.]+@example\.com/)![0];
  await someone.click();
  await dialog(admin).getByRole("button", { name: "Delete" }).click();
  const sure = dialog(admin).last();
  await expect(sure.getByRole("button", { name: "Delete account" })).toBeDisabled();
  await sure.getByLabel("Type “delete” to confirm").fill("Delete");
  await sure.getByRole("button", { name: "Delete account" }).click();
  await expect(admin.getByText(/ is deleted$/)).toBeVisible();
  await expect(admin.getByText(email)).toHaveCount(0);
});

test("an announcement reaches a student, who can put it away", async ({ admin, student }) => {
  const title = `Hall closed ${Date.now() % 100_000}`;
  await admin.goto("/admin/announcements");
  await admin.getByRole("button", { name: "New announcement" }).click();
  await dialog(admin).getByRole("textbox", { name: "Title" }).fill(title);
  await dialog(admin).getByLabel("More, if it needs it").fill("Use the gym instead.");
  await expect(dialog(admin).locator("[inert]")).toContainText(`${title}. Use the gym instead.`);
  await dialog(admin).getByRole("button", { name: "Announce" }).click();
  await expect(admin.getByRole("region", { name: "Showing now" })).toContainText(title);

  // Whenever it's read: in the middle of a class, or once school's over and Today has moved on to the next day.
  await student.goto(`/today?${at("16:30")}`);
  await expect(student.getByText(`${title}.`)).toBeVisible();
  await student.goto(`/today?${at("09:20")}`);
  await expect(student.getByText(`${title}.`)).toBeVisible();
  await student.getByRole("button", { name: `Dismiss “${title}”` }).click();
  await expect(student.getByText(`${title}.`)).toHaveCount(0);
  await student.waitForLoadState("networkidle");
  await student.reload();
  await expect(student.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(student.getByText(`${title}.`)).toHaveCount(0);

  await admin.getByRole("button", { name: new RegExp(title) }).click();
  await dialog(admin).getByRole("button", { name: "Remove" }).click();
  await dialog(admin).last().getByRole("button", { name: "Remove" }).click();
  await expect(admin.getByText("Announcement removed")).toBeVisible();
  await expect(admin.getByRole("button", { name: new RegExp(title) })).toHaveCount(0);
});

test("feedback gets dealt with, and the switches work", async ({ admin }) => {
  await admin.goto("/admin/feedback");
  const first = admin.getByRole("listitem").filter({ hasText: "canteen" });
  await expect(first.getByRole("link", { name: "Reply" })).toHaveAttribute("href", /^mailto:student@example\.com\?subject=.*canteen/);
  await first.getByRole("button", { name: "Done" }).click();
  await expect(first).toHaveCount(0);
  await admin.getByRole("button", { name: "Undo" }).click();
  await expect(first).toBeVisible();

  await admin.goto("/admin/settings");
  await admin.getByRole("switch", { name: "Sign-ups" }).click();
  await dialog(admin).getByRole("button", { name: "Close sign-ups" }).click();
  await expect(admin.getByText("Sign-ups are closed")).toBeVisible();
  await expect.poll(async () => (await (await admin.request.get("/api/auth-options")).json()).signups).toBe(false);
  await admin.getByRole("switch", { name: "Sign-ups" }).click();
  await expect(admin.getByText("Sign-ups are open")).toBeVisible();
  await admin.getByLabel("The most to spend in a month").fill("7.5");
  await admin.getByRole("button", { name: "Save" }).click();
  await expect(admin.getByText("Importing stops at US$7.50 a month")).toBeVisible();
  await admin.getByLabel("The most to spend in a month").fill("5");
  await admin.getByRole("button", { name: "Save" }).click();
  await admin.goto("/admin/log");
  await expect(admin.getByText("You changed the monthly cap from US$5.00 to US$7.50").first()).toBeVisible();
});

test("anyone else is turned away", async ({ student }) => {
  for (const path of ["/admin", "/admin/people", "/admin/bells/sghs-year-9"]) {
    await student.goto(path);
    await expect(student.getByRole("heading", { name: "This part isn’t for you" })).toBeVisible();
    await expect(student.getByRole("navigation", { name: "Admin" })).toHaveCount(0);
  }
  for (const path of ["overview", "users", "school", "settings", "imports", "announcements", "feedback", "audit"]) expect((await student.request.get(`/api/admin/${path}`)).status()).toBe(403);
  await student.getByRole("link", { name: "Back to Today" }).click();
  await expect(student).toHaveURL(/\/today/);
});

test("nothing about other people stays on the device", async ({ admin }) => {
  for (const path of ["/admin", "/admin/people", "/admin/feedback", "/admin/imports", "/admin/log"]) {
    await admin.goto(path);
    await admin.waitForLoadState("networkidle");
  }
  await expect(admin.getByRole("heading", { level: 1 })).toHaveText("Log");
  const kept = await admin.evaluate(async () => {
    const cached = await Promise.all((await caches.keys()).map(async (name) => (await (await caches.open(name)).keys()).map((r) => r.url)));
    return JSON.stringify([{ ...localStorage }, { ...sessionStorage }, cached, (await indexedDB.databases()).map((d) => d.name)]);
  });
  expect(kept).not.toMatch(/user-\d|canteen|tanaka|\/admin/i);
});

test.describe("on a small phone", () => {
  test("every page fits, and can be got to", async ({ browser }) => {
    const page = await as(browser, "admin", { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
    await page.goto(`/admin?${at("09:20")}`);
    for (const name of ["People", "Bells and dates", "Announcements", "Imports", "Feedback", "Settings", "Log", "Overview"]) {
      await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name }).click();
      await expect(page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name })).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), name).toBeLessThanOrEqual(0);
    }
    await page.goto(`/admin/bells/sghs-year-9?${at("09:20")}`);
    await expect(page.getByLabel("Period 1 ends")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.context().close();
  });
});
