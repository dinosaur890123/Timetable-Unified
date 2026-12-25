import { cx } from "@/components/ui/cx";

/** A period number, or a subject's short name, on the subject's colour. Without a colour it's an outline. */
export const SubjectTile = ({ colour, children, strong, className }: { colour?: number | null; children?: React.ReactNode; /** Inverted, for sitting on the subject's own fill. */ strong?: boolean; className?: string }) => (
  <span
    aria-hidden
    data-subject={colour ?? undefined}
    className={cx(
      "grid size-9 shrink-0 place-items-center rounded-control text-small font-semibold tabular-nums",
      colour === null || colour === undefined ? "text-fg-3 shadow-[inset_0_0_0_1.5px_var(--line)]" : strong ? "bg-ink text-fill" : "bg-fill text-ink",
      className,
    )}
  >
    {children}
  </span>
);

/** The smallest way to say which subject. */
export const SubjectDot = ({ colour, className }: { colour: number; className?: string }) => <span aria-hidden data-subject={colour} className={cx("size-2 shrink-0 rounded-full bg-solid", className)} />;
