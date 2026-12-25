import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cx } from "./cx";
import { Loader } from "./Loader";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const BASE = "press inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-control font-medium disabled:opacity-45 aria-busy:cursor-progress";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-fg text-ground hover:bg-fg/88",
  secondary: "bg-wash-2 text-fg hover:bg-fg/15",
  ghost: "text-fg-2 hover:bg-wash hover:text-fg",
  danger: "bg-danger-wash text-danger hover:bg-danger/20",
};
const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-small pointer-coarse:h-10",
  md: "h-10 px-4 text-body pointer-coarse:h-11",
  lg: "h-12 px-6 text-lead",
};

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  /** Something's happening. The label stays and it can't be pressed twice. */
  busy?: boolean;
  /** Makes it a link that looks like a button. */
  href?: string;
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
};

export const Button = ({ variant = "secondary", size = "md", icon, busy, href, className, children, disabled, onClick, ref, ...rest }: Props) => {
  const look = cx(BASE, VARIANTS[variant], SIZES[size], className);
  if (href) {
    return (
      <Link href={href} className={look} onClick={onClick as never} aria-label={rest["aria-label"]}>
        {icon}
        {children}
      </Link>
    );
  }
  return (
    <button ref={ref} type="button" {...rest} disabled={disabled} aria-busy={busy || undefined} aria-disabled={busy || undefined} onClick={busy ? undefined : onClick} className={look}>
      {busy ? <Loader size={16} decorative /> : icon}
      {children}
    </button>
  );
};
