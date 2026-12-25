import { ARC_PATHS } from "../ring/arcs";
import { cx } from "./cx";
import "./loader.css";

/** Five arcs with a light going round them. For waits long enough to notice, never as decoration. */
export const Loader = ({ size = 28, decorative = false, className }: { size?: number; decorative?: boolean; className?: string }) => (
  <svg
    viewBox="0 0 48 48" width={size} height={size} className={cx("loader shrink-0", className)}
    role={decorative ? undefined : "status"} aria-label={decorative ? undefined : "Loading"} aria-hidden={decorative || undefined}
  >
    <g fill="none" stroke="currentColor" strokeWidth="4.6" strokeLinecap="round">
      <path d={ARC_PATHS.join("")} opacity="0.2" />
      {ARC_PATHS.map((d, i) => <path key={d} d={d} className="loader__arc" style={{ animationDelay: `${(i - 5) * 0.2}s` }} />)}
    </g>
  </svg>
);
