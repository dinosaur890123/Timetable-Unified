import { expect, test, type Page, type Route } from "@playwright/test";

// The server isn't needed: every answer it could give is made up here.
type Reply = { status?: number; json?: unknown; headers?: Record<string, string> } | "offline" | "never";
const no = (status: number, code: string): Reply => ({ status, json: { code, message: code } });

const serve = async (page: Page, replies: Record<string, Reply> = {}, options = { google: false, signups: true }) => {
  const sent: { path: string; body: Record<string, unknown> | null }[] = [];
  await page.route("**/api/auth-options", route => route.fulfill({ json: options }));
  await page.route("**/api/auth/**", async (route: Route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/auth/", "");
    if (route.request().method() === "POST") sent.push({ path, body: route.request().postDataJSON() });
    const reply = replies[path];
    if (reply === "offline") return route.abort("failed");
    if (reply === "never") return;
    return route.fulfill(reply ?? (path === "get-session" ? { json: null } : { json: { status: true } }));
  });
  await page.route("**/today*", route => route.fulfill({ contentType: "text/html", body: "<h1>Today</h1>" }));
  return sent;
};

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const signIn = async (page: Page, email = "ada@example.com", password = "correct horse") => {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.keyboard.press("Enter");
};
const signUp = async (page: Page) => {
  await page.getByLabel("First name").fill("Ada");
  await signIn(page);
};
/** The field this message belongs to, by way of aria-describedby. */
const describedBy = (page: Page, label: string) => page.getByLabel(label, { exact: true }).evaluate(el => document.getElementById(el.getAttribute("aria-describedby") ?? "")?.textContent);

test.use({ contextOptions: { reducedMotion: "reduce" } });

test.describe("signing up", () => {
  test("sends the details, then says to check your email and can send it again", async ({ page }) => {
    await page.clock.install();
    const sent = await serve(page);
    await page.goto("/sign-up?next=%2Fweek");
    await signUp(page);
    await expect(page.getByRole("heading", { name: "Check your email." })).toBeFocused();
    await expect(page.getByText("ada@example.com")).toBeVisible();
    expect(sent[0]).toEqual({
      path: "sign-up/email",
      body: { name: "Ada", email: "ada@example.com", password: "correct horse", callbackURL: "/verify-email?done=1&next=%2Fweek" },
    });

    const again = page.locator(".auth-actions button").first();
    await expect(again).toHaveAttribute("aria-disabled", "true");
    await page.clock.runFor(31_000);
    await expect(again).not.toHaveAttribute("aria-disabled", /.*/);
    await again.click();
    await expect.poll(() => sent.at(-1)?.path).toBe("send-verification-email");

    await button(page, "Use a different email").click();
    await expect(page.getByLabel("First name")).toHaveValue("Ada");
    await expect(page.getByLabel("Email")).toHaveValue("ada@example.com");
  });

  test("says what's missing next to each field, and nothing moves", async ({ page }) => {
    const sent = await serve(page);
    await page.goto("/sign-up");
    const create = button(page, "Create account");
    const before = await create.boundingBox();
    await create.click();
    await expect(page.getByLabel("First name")).toBeFocused();
    await expect(page.getByLabel("First name")).toHaveAttribute("aria-invalid", "true");
    expect(await describedBy(page, "First name")).toBe("Enter your first name.");
    expect(await describedBy(page, "Email")).toBe("Enter your email.");
    expect(await describedBy(page, "Password")).toBe("Choose a password.");
    expect(await create.boundingBox()).toEqual(before);
    expect(sent).toEqual([]);

    await page.getByLabel("First name").fill("Ada");
    await expect(page.getByLabel("First name")).not.toHaveAttribute("aria-invalid", /.*/);
  });

  test("points to signing in when the email is taken", async ({ page }) => {
    await serve(page, { "sign-up/email": no(422, "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") });
    await page.goto("/sign-up");
    await signUp(page);
    await expect(page.getByLabel("Email")).toBeFocused();
    expect(await describedBy(page, "Email")).toBe("That email already has an account. Sign in");
  });

  test("is clear when sign-ups are closed", async ({ page }) => {
    await serve(page, {}, { google: true, signups: false });
    await page.goto("/sign-up");
    await expect(page.getByRole("heading", { name: "Sign-ups are closed." })).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveCount(0);
  });

  test("is clear when they close while you're typing", async ({ page }) => {
    await serve(page, { "sign-up/email": no(403, "SIGNUPS_CLOSED") });
    await page.goto("/sign-up");
    await signUp(page);
    await expect(page.getByRole("heading", { name: "Sign-ups are closed." })).toBeFocused();
  });

  test("shows it's working without changing size, and can't be sent twice", async ({ page }) => {
    const sent = await serve(page, { "sign-up/email": "never" });
    await page.goto("/sign-up");
    const create = page.locator("form button[type=submit]");
    const before = await create.boundingBox();
    await signUp(page);
    await expect(create).toHaveAttribute("data-busy", "");
    expect(await create.boundingBox()).toEqual(before);
    await page.keyboard.press("Enter");
    await create.click({ force: true });
    expect(sent).toHaveLength(1);
  });
});

test.describe("signing in", () => {
  const session = { json: { redirect: false, token: "t", user: { id: "1" } } };

  test("goes to today", async ({ page }) => {
    await serve(page, { "sign-in/email": session });
    await page.goto("/sign-in");
    await signIn(page);
    await page.waitForURL("**/today");
  });

  test("won't be sent off to another site", async ({ page }) => {
    await serve(page, { "sign-in/email": session });
    await page.goto("/sign-in?next=https%3A%2F%2Fexample.com");
    await signIn(page);
    await page.waitForURL("**/today");
  });

  test("a wrong password is said by the password, ready to be typed over", async ({ page }) => {
    await serve(page, { "sign-in/email": no(401, "INVALID_EMAIL_OR_PASSWORD") });
    await page.goto("/sign-in");
    await signIn(page);
    await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
    expect(await describedBy(page, "Password")).toBe("That email and password don’t match.");
  });

  test("an unconfirmed email can get a new link", async ({ page }) => {
    const sent = await serve(page, { "sign-in/email": no(403, "EMAIL_NOT_VERIFIED") });
    await page.goto("/sign-in");
    await signIn(page);
    await expect(page.getByRole("heading", { name: "Check your email." })).toBeVisible();
    await page.locator(".auth-actions button").first().click();
    await expect.poll(() => sent.at(-1)?.body).toEqual({ email: "ada@example.com", callbackURL: "/verify-email?done=1" });
  });

  const troubles: [string, Reply, RegExp][] = [
    ["too many tries", { status: 429, headers: { "X-Retry-After": "42" }, json: { message: "Too many requests" } }, /Try again in 42 seconds/],
    ["no connection", "offline", /couldn’t reach Synchron/],
    ["a server error", { status: 500, json: {} }, /our end/],
  ];
  for (const [name, reply, words] of troubles) {
    test(`${name} is explained, and the form still works`, async ({ page }) => {
      await serve(page, { "sign-in/email": reply });
      await page.goto("/sign-in");
      const before = await button(page, "Sign in").boundingBox();
      await signIn(page);
      await expect(page.locator(".auth-note")).toHaveText(words);
      await expect(page.locator(".auth-note")).toBeFocused();
      expect(await button(page, "Sign in").boundingBox()).toEqual(before);
      await expect(page.getByLabel("Email")).toHaveValue("ada@example.com");
    });
  }

  test("a link opened somewhere else says why it's asking", async ({ page }) => {
    await serve(page, { "sign-in/email": session });
    await page.goto("/sign-in?confirm=1");
    await expect(page.getByText("Sign in here to confirm your email.")).toBeVisible();
    await signIn(page);
    await page.waitForURL("**/today");
  });

  test("Google shows up only when it's offered, and goes where the server says", async ({ page }) => {
    const sent = await serve(page, { "sign-in/social": { json: { url: "/today?from=google", redirect: true } } }, { google: true, signups: true });
    await page.goto("/sign-in?next=/week");
    await button(page, "Continue with Google").click();
    await page.waitForURL("**/today?from=google");
    expect(sent[0].body).toMatchObject({ provider: "google", callbackURL: "/week", errorCallbackURL: "/sign-in?next=%2Fweek" });
  });

  test("Google isn't there when it isn't set up", async ({ page }) => {
    await serve(page);
    await page.goto("/sign-in");
    await expect(button(page, "Sign in")).toBeVisible();
    await expect(button(page, "Continue with Google")).toHaveCount(0);
  });

  test("someone already signed in is sent on, but not round in circles", async ({ page }) => {
    await serve(page, { "get-session": { json: { session: { id: "1" }, user: { id: "1" } } } });
    await page.goto("/sign-in");
    await page.waitForURL("**/today");
    await page.goto("/sign-in");
    await page.waitForTimeout(800);
    expect(new URL(page.url()).pathname).toBe("/sign-in");
  });

  test("a password can be shown and hidden", async ({ page }) => {
    await serve(page);
    await page.goto("/sign-in");
    const password = page.getByLabel("Password", { exact: true });
    await password.fill("correct horse");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(password).toHaveAttribute("type", "password");
  });

  test("works with a password manager", async ({ page }) => {
    await serve(page);
    await page.goto("/sign-in");
    await expect(page.getByLabel("Email")).toHaveAttribute("autocomplete", "username");
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("autocomplete", "current-password");
    await page.goto("/sign-up");
    await expect(page.getByLabel("Email")).toHaveAttribute("autocomplete", "email");
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("autocomplete", "new-password");
    for (const input of await page.locator("input").all()) expect(await input.evaluate(el => getComputedStyle(el).fontSize)).toBe("16px");
  });
});

test.describe("a forgotten password", () => {
  test("never says whether there's an account", async ({ page }) => {
    const sent = await serve(page);
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill("ada@example.com");
    await page.keyboard.press("Enter");
    await expect(page.getByText(/If there’s an account for ada@example.com/)).toBeVisible();
    expect(sent[0]).toEqual({ path: "request-password-reset", body: { email: "ada@example.com", redirectTo: "/reset-password" } });
  });

  test("is replaced from the link", async ({ page }) => {
    const sent = await serve(page);
    await page.goto("/reset-password?token=abc");
    await page.getByLabel("New password").fill("a longer one");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Password changed." })).toBeFocused();
    expect(sent[0].body).toEqual({ token: "abc", newPassword: "a longer one" });
  });

  test("an old link leads to a new one", async ({ page }) => {
    await serve(page, { "reset-password": no(400, "INVALID_TOKEN") });
    await page.goto("/reset-password?token=abc");
    await page.getByLabel("New password").fill("a longer one");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "That link has expired." })).toBeVisible();
    for (const query of ["", "?error=INVALID_TOKEN"]) {
      await page.goto(`/reset-password${query}`);
      await expect(page.getByRole("link", { name: "Get a new link" })).toHaveAttribute("href", "/forgot-password");
    }
  });
});

test.describe("confirming an email", () => {
  test("signs you in when the server has", async ({ page }) => {
    await serve(page, { "get-session": { json: { session: { id: "1" }, user: { id: "1" } } } });
    await page.goto("/verify-email?done=1");
    await expect(page.getByRole("heading", { name: "Email confirmed." })).toBeVisible();
    await page.waitForURL("**/today");
  });

  test("otherwise leads to signing in", async ({ page }) => {
    await serve(page);
    await page.goto("/verify-email?done=1&next=%2Fweek");
    await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=%2Fweek");
  });

  test("checks a token itself if it's given one", async ({ page }) => {
    await serve(page);
    await page.goto("/verify-email?token=abc");
    await expect(page.getByRole("heading", { name: "Email confirmed." })).toBeVisible();
  });

  test("an expired link can be replaced", async ({ page }) => {
    const sent = await serve(page);
    await page.goto("/verify-email?done=1&error=TOKEN_EXPIRED");
    await expect(page.getByRole("heading", { name: "That link has expired." })).toBeVisible();
    await page.getByLabel("Email").fill("ada@example.com");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Check your email." })).toBeVisible();
    expect(sent[0].path).toBe("send-verification-email");
  });
});
