import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cx } from "./cx";
import { tip } from "./Tooltip";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  /** Its name, read out and shown as a tooltip. */
  label: string;
  /** The keyboard shortcut, shown in the tooltip. */
  keys?: string;
  size?: "sm" | "md";
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
};

export const IconButton = ({ label, keys, size = "md", className, children, ref, ...rest }: Props) => (
  <button
    ref={ref}
    type="button"
    aria-label={label}
    {...tip(label, keys)}
    {...rest}
    className={cx(
      "press hit grid shrink-0 place-items-center rounded-control text-fg-2 hover:bg-wash hover:text-fg disabled:opacity-40",
      size === "sm" ? "size-8" : "size-10",
      className,
    )}
  >
    {children}
  </button>
);
