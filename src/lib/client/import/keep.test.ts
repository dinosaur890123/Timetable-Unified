import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY } from "./editor";
import { dropDraft, keepDraft, parseDraft, readDraft, storedDraft, watchDrafts, type Kept } from "./keep";

const who = { userId: "u1", yearGroup: 9, schoolYear: 2026 };
const work: Omit<Kept, "v" | "at"> = { ...who, origin: "hand", letter: "B", letterNote: null, notices: [], week: EMPTY, boxes: null, asked: false };

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

describe("an unfinished week", () => {
  it("is there for the same person, and starts with the name that signing out clears", () => {
    expect(keepDraft("new", work)).toBe(true);
    expect(localStorage.getItem("synchron:draft:new")).toBeTruthy();
    expect(readDraft("new", who)).toMatchObject(work);
    expect(readDraft("edit-A", who)).toBeNull();
  });
  it("isn't for anyone else, another year, or after a day", () => {
    keepDraft("new", work);
    const stored = storedDraft("new");
    expect(parseDraft(stored, { ...who, userId: "u2" })).toBeNull();
    expect(parseDraft(stored, { ...who, schoolYear: 2027 })).toBeNull();
    expect(parseDraft(stored, { ...who, yearGroup: 10 })).toMatchObject({ yearGroup: 10 }); // it moves up with them
    expect(parseDraft(stored, who, Date.now() + 23 * 3_600_000)).not.toBeNull();
    expect(parseDraft(stored, who, Date.now() + 25 * 3_600_000)).toBeNull();
  });
  it("survives rubbish, and a browser that won't keep anything", () => {
    for (const stored of ["{", "null", "[]", '{"v":1}', '{"v":2,"week":{}}']) expect(parseDraft(stored, who)).toBeNull();
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("No"); }, setItem: () => { throw new Error("Full"); }, removeItem: () => { throw new Error("No"); } });
    expect(keepDraft("new", work)).toBe(false);
    expect(readDraft("new", who)).toBeNull();
    expect(() => dropDraft("new")).not.toThrow();
  });
  it("says when it's been thrown away", () => {
    const tell = vi.fn();
    const stop = watchDrafts(tell);
    keepDraft("new", work);
    dropDraft("new");
    expect(tell).toHaveBeenCalledTimes(1);
    expect(storedDraft("new")).toBeNull();
    stop();
  });
});
