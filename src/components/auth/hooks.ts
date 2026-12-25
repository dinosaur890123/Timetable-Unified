"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "./client";
import { nextPath } from "./next-path";

const never = () => () => {};

/** The query string. Empty while the server renders, so these pages can be built ahead and open at once. */
export const useQuery = () => useSyncExternalStore(never, () => window.location.search, () => "");

export type AuthOptions = { google: boolean; signups: boolean };

let known: AuthOptions | null = null;

/** What the server offers right now, or the last answer if it can't be reached. */
export const fetchAuthOptions = async () => {
  try {
    const response = await fetch("/api/auth-options");
    const body: Partial<AuthOptions> | null = response.ok ? await response.json() : null;
    if (typeof body?.google === "boolean" && typeof body.signups === "boolean") known = { google: body.google, signups: body.signups };
  } catch {
    // Offline. The form says so when it's sent.
  }
  return known;
};

/** Whether there's a Google button, and whether sign-ups are open. Starts from what the page was built with. */
export const useAuthOptions = (google: boolean): AuthOptions => {
  const [options, setOptions] = useState<AuthOptions>(() => known ?? { google, signups: true });
  useEffect(() => {
    let current = true;
    fetchAuthOptions().then(next => { if (next && current) setOptions(next); });
    return () => { current = false; };
  }, []);
  return options;
};

export const hasSession = async () => {
  try {
    const { data } = await authClient.getSession();
    return Boolean(data?.session);
  } catch {
    return false;
  }
};

const FORWARDED = "synchron:forwarded";

/**
 * Someone already signed in has no use for these pages, so send them on. Once: if the app sends them straight back, its
 * check knows better than this one. With `again`, also looks whenever the tab is come back to, for a link opened in another.
 */
export const useForwardSignedIn = ({ again = false } = {}) => {
  const router = useRouter();
  useEffect(() => {
    let current = true;
    const look = async () => {
      if (document.visibilityState !== "visible" || !(await hasSession()) || !current) return;
      const last = Number(sessionStorage.getItem(FORWARDED));
      if (Date.now() - last < 10_000) return;
      sessionStorage.setItem(FORWARDED, String(Date.now()));
      router.replace(nextPath(new URLSearchParams(window.location.search).get("next")));
    };
    look();
    if (again) document.addEventListener("visibilitychange", look);
    return () => {
      current = false;
      document.removeEventListener("visibilitychange", look);
    };
  }, [router, again]);
};
