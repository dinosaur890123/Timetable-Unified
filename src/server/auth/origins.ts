import "server-only";
import { SCHOOLS } from "@/lib/schools";
import { appUrl, isProduction, vercelHosts } from "../env";

/** The hosts this app answers to: every school's, wherever NEXT_PUBLIC_APP_URL says, and this deployment's own on Vercel. */
export const allowedHosts = (): string[] => {
  const hosts = [new URL(appUrl()).host, ...Object.values(SCHOOLS).flatMap((school) => school.hosts), ...vercelHosts()];
  if (!isProduction()) hosts.push("localhost:*", "127.0.0.1:*");
  return [...new Set(hosts)];
};

/** Plain http is only for a server on your own machine. */
export const protocol = (): "http" | "https" => (new URL(appUrl()).protocol === "http:" ? "http" : "https");

export const trustedOrigins = (): string[] => [appUrl(), ...allowedHosts().map((host) => `${host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https"}://${host}`)];

/** Whether a page at `origin` may change things. A browser sends this header itself and a page can't fake it. */
export const isTrustedOrigin = (origin: string | null): boolean => {
  if (!origin) return false;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.origin !== origin) return false;
  return trustedOrigins().some((trusted) => (trusted.endsWith(":*") ? origin.startsWith(trusted.slice(0, -1)) : trusted === origin));
};

/** The address of the site this request came in on, if it's one of ours. */
export const siteFor = (request: Request | undefined): string => {
  const host = request?.headers.get("host")?.toLowerCase();
  return host && isTrustedOrigin(`${protocol()}://${host}`) ? `${protocol()}://${host}` : appUrl();
};
