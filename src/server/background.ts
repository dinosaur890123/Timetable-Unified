import "server-only";
import { after } from "next/server";
import { log } from "./log";

const pending = new Set<Promise<void>>();

/** Work that shouldn't hold up the response. It mustn't matter to the student if it fails. */
export const background = (name: string, work: () => Promise<unknown>) => {
  const run = async () => {
    try {
      await work();
    } catch (error) {
      log.error(name, error);
    }
  };
  try {
    after(run);
  } catch {
    // Not inside a request, such as in a test.
    const promise = run().finally(() => pending.delete(promise));
    pending.add(promise);
  }
};

/** For tests: waits until everything that was started has finished. */
export const settled = async () => {
  while (pending.size) await Promise.all(pending);
};
