import { describe, expect, it } from "vitest";
import type { Problem } from "./client";
import { checkField, explain, explainGoogle, signupsAreClosed } from "./messages";
import { nextPath, withNext } from "./next-path";
import { hasSessionCookie } from "./session-cookie";

const problem = (over: Partial<Problem>): Problem => ({ code: "", status: 400, retryAfter: 0, ...over });

describe("where to go after signing in", () => {
  it("goes to a page on this site", () => {
    expect(nextPath("/week")).toBe("/week");
    expect(nextPath("/tasks?done=1#top")).toBe("/tasks?done=1#top");
  });

  it.each([
    null, undefined, "", "week", "https://example.com", "//example.com", "/\\example.com", "/%0d/../\n//example.com", "javascript:alert(1)", "/..//example.com",
  ])("falls back to today for %j", next => {
    expect(nextPath(next)).toBe("/today");
  });

  it("never goes back to a signed-out page or the API", () => {
    for (const path of ["/", "/sign-in", "/sign-up?next=/week", "/reset-password?token=x", "/verify-email", "/api/auth/sign-out"]) {
      expect(nextPath(path)).toBe("/today");
    }
  });

  it("carries on between pages", () => {
    expect(withNext("/sign-up", "?next=%2Fweek")).toBe("/sign-up?next=%2Fweek");
    expect(withNext("/verify-email?done=1", "?next=/tasks")).toBe("/verify-email?done=1&next=%2Ftasks");
    expect(withNext("/sign-up", "?next=https://example.com")).toBe("/sign-up");
  });
});

describe("the session cookie", () => {
  const cookie = (name: string, value = "abc") => [{ name, value }];
  it("is spotted with or without its prefix", () => {
    expect(hasSessionCookie(cookie("better-auth.session_token"))).toBe(true);
    expect(hasSessionCookie(cookie("__Secure-better-auth.session_token"))).toBe(true);
  });
  it("isn't confused with anything else", () => {
    expect(hasSessionCookie([])).toBe(false);
    expect(hasSessionCookie(cookie("better-auth.session_data"))).toBe(false);
    expect(hasSessionCookie(cookie("better-auth.session_token", ""))).toBe(false);
  });
});

describe("what people are told", () => {
  it("points at the field that's wrong", () => {
    expect(explain(problem({ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 }))).toMatchObject({ field: "password" });
    expect(explain(problem({ code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", status: 422 }))).toMatchObject({ field: "email", action: "sign-in" });
  });

  it("says how long to wait", () => {
    expect(explain(problem({ status: 429 })).text).toBe("Too many tries. Wait a minute, then try again.");
    expect(explain(problem({ status: 429, retryAfter: 42 })).text).toBe("Too many tries. Try again in 42 seconds.");
    expect(explain(problem({ status: 429, retryAfter: 600 })).text).toBe("Too many tries. Try again in 10 minutes.");
  });

  it("tells being offline from the server being down", () => {
    expect(explain(problem({ code: "NO_CONNECTION", status: 0 }), false).text).toMatch(/offline/);
    expect(explain(problem({ code: "NO_CONNECTION", status: 0 }), true).text).toMatch(/couldn’t reach/);
    expect(explain(problem({ status: 500 })).text).toMatch(/our end/);
  });

  it("knows when sign-ups are closed", () => {
    for (const code of ["EMAIL_PASSWORD_SIGN_UP_DISABLED", "SIGNUPS_CLOSED", "SIGN_UPS_CLOSED"]) expect(signupsAreClosed(problem({ code }))).toBe(true);
    for (const code of ["", "INVALID_ORIGIN", "USER_ALREADY_EXISTS"]) expect(signupsAreClosed(problem({ code }))).toBe(false);
  });

  it("explains Google in plain words", () => {
    expect(explainGoogle("account_not_linked").text).toMatch(/password/);
    expect(explainGoogle("SIGNUPS_CLOSED").text).toMatch(/closed/);
    expect(explainGoogle("ACCOUNT_DISABLED").text).toMatch(/turned off/);
    expect(explainGoogle("access_denied").text).toMatch(/didn’t finish/);
  });

  it("checks fields before sending them", () => {
    expect(checkField("name", "  ")).toBeTruthy();
    expect(checkField("name", "x".repeat(41))).toBeTruthy();
    expect(checkField("email", "ada@example")).toBeTruthy();
    expect(checkField("email", " ada@example.com ")).toBeUndefined();
    expect(checkField("password", "1234567")).toBeTruthy();
    expect(checkField("password", "1234567", true)).toBeUndefined();
    expect(checkField("password", "x".repeat(129))).toBeTruthy();
  });
});
