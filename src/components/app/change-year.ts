import type { Bundle } from "@/lib/api/contract";
import { store } from "@/lib/client/app";
import { plural } from "@/lib/client/format";
import { classesWithoutPeriod, yearPatch } from "@/lib/client/year";
import { toast } from "../ui/Toast";

/** Moves someone to another year group, timetable and all, and says what that did. */
export const changeYear = (bundle: Bundle, yearGroup: number, today: string) => {
  const before = bundle.user.yearGroup;
  if (yearGroup === before) return;
  const hidden = classesWithoutPeriod(bundle, yearGroup, today);
  store.patchProfile(yearPatch(bundle.school, yearGroup, today));
  toast(
    hidden ? `You’re in Year ${yearGroup}. ${plural(hidden, "class is", "classes are")} in a period Year ${yearGroup} doesn’t have, so ${hidden === 1 ? "it’s" : "they’re"} hidden.` : `You’re in Year ${yearGroup}`,
    { action: before === null ? undefined : { label: "Undo", run: () => store.patchProfile(yearPatch(bundle.school, before, today)) } },
  );
};
