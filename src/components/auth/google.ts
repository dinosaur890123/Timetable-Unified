import "server-only";

/** The first guess at whether to draw the Google button, so it's there from the start. /api/auth-options has the last word. */
export const googleIsSetUp = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
