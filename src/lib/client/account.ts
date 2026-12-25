"use client";

import { store } from "./app";
import { dropPicture } from "./import/keep";
import { leaveFor } from "./navigate";

const FIXTURES = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_FIXTURES === "1";

/** Forgets the student on this device: the bundle, their look, and anything the service worker might have kept. */
export const forgetDevice = () => {
  store.clear();
  void dropPicture();
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith("synchron:")) localStorage.removeItem(key);
    sessionStorage.removeItem("synchron:day");
  } catch {
    // Nothing was kept, then.
  }
};

/** Ends the session, then clears this device. Throws if the server can't be reached, because then they're still signed in. */
export const signOut = async () => {
  if (!FIXTURES) {
    const { createAuthClient } = await import("better-auth/react");
    const { error } = await createAuthClient().signOut();
    if (error) throw new Error("Sign out failed");
  }
  forgetDevice();
  leaveFor("/");
};
