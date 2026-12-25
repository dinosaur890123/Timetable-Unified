import type { ReactNode } from "react";

/** The buttons at the end of a form in a dialog or sheet. They stay in sight while the rest scrolls (the margins cancel the padding around them). `left` is for removing things. */
export const FormFooter = ({ left, children }: { left?: ReactNode; children: ReactNode }) => (
  <div className="sticky -bottom-6 z-[1] -mx-6 -mb-6 flex flex-wrap items-center gap-2 border-t border-line bg-raised px-6 py-4 max-md:-mx-5 max-md:px-5">
    {left}
    <span className="flex-1" />
    {children}
  </div>
);
