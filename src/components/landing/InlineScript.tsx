"use client";

/** Runs while the page is still being read, before anything is painted. Does nothing when a page is reached by a link. */
export const InlineScript = ({ code }: { code: string }) => (
  <script
    type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
    suppressHydrationWarning
    dangerouslySetInnerHTML={{ __html: code }}
  />
);
