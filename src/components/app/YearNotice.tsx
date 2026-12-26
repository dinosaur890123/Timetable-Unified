"use client";

import { store, useBundle } from "@/lib/client/app";
import { useToday } from "@/lib/client/clock";
import { yearPatch, yearToAsk } from "@/lib/client/year";
import { Button } from "../ui/Button";
import { Notice } from "../ui/Page";
import { changeYear } from "./change-year";

/** Asked once, when there's a new school year and the next year group is open. */
export const YearNotice = ({ className }: { className?: string }) => {
  const bundle = useBundle();
  const today = useToday();
  const ask = yearToAsk(bundle, today);
  if (!ask) return null;
  const { yearGroup } = bundle.user;
  return (
    <Notice
      className={className}
      action={(
        <>
          <Button size="sm" variant="primary" onClick={() => changeYear(bundle, ask.next, today)}>Year {ask.next}</Button>
          <Button size="sm" onClick={() => store.patchProfile(yearPatch(bundle.school, yearGroup!, today))}>Still Year {yearGroup}</Button>
        </>
      )}
    >
      Which year are you in for {ask.schoolYear}?
    </Notice>
  );
};
