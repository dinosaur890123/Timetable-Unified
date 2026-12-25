/** Whether the browser has a Better Auth session cookie, which may have a "__Secure-" prefix. Says nothing about it being valid. */
export const hasSessionCookie = (cookies: { name: string; value: string }[]) =>
  cookies.some(({ name, value }) => name.endsWith("better-auth.session_token") && value !== "");
