import { sghs } from "./sghs";
import type { SchoolConfig } from "./types";

export type { SchoolConfig } from "./types";

/** To add a school: write its file next to sghs.ts and list it here. */
export const SCHOOLS: Record<string, SchoolConfig> = { sghs };
export const DEFAULT_SCHOOL = sghs;

/** Which school a request is for. Previews and localhost get the default. */
export const schoolForHost = (host: string | null | undefined): SchoolConfig => {
  const name = host?.split(":")[0].toLowerCase();
  return Object.values(SCHOOLS).find((s) => name && s.hosts.includes(name)) ?? DEFAULT_SCHOOL;
};
