const HOME = "/today";
// Going back to one of these after signing in would only lead round in a circle.
const NOT_WORTH_RETURNING_TO = /^\/($|api\/|sign-in|sign-up|forgot-password|reset-password|verify-email)/;

/** Where to go after signing in: `next` when it's a page on this site, or today. */
export const nextPath = (next: string | null | undefined): string => {
  if (!next || !next.startsWith("/") || /[\\\u0000-\u001f\u007f]/.test(next)) return HOME;
  try {
    const url = new URL(next, "https://here.invalid");
    if (url.origin !== "https://here.invalid" || url.pathname.startsWith("//")) return HOME;
    return NOT_WORTH_RETURNING_TO.test(url.pathname) ? HOME : url.pathname + url.search + url.hash;
  } catch {
    return HOME;
  }
};

/** Keeps `next` when moving between the signed-out pages. */
export const withNext = (path: string, search: string) => {
  const next = nextPath(new URLSearchParams(search).get("next"));
  if (next === HOME) return path;
  return `${path}${path.includes("?") ? "&" : "?"}next=${encodeURIComponent(next)}`;
};
