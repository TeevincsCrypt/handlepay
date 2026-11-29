import { useId } from "react";
import { clsx as cx } from "clsx";
import { H_PATH } from "./logo-paths";

/**
 * The official HandlePay logo: the brush "H".
 * Default: violet gradient (lavender → accent) for light backgrounds. `inverted` for dark backgrounds.
 * Height-driven — set the height with className (e.g. "h-10"); width follows.
 */
export function Logo({ inverted, className }: { inverted?: boolean; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="88 24 100 142" className={cx("h-10 w-auto", className)} role="img" aria-label="HandlePay">
      <defs>
        <linearGradient id={`hp-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={inverted ? "#ffffff" : "#8f86ff"} />
          <stop offset="1" stopColor={inverted ? "#c7c3ff" : "#5b4ff0"} />
        </linearGradient>
      </defs>
      <path d={H_PATH} fill={`url(#hp-${id})`} />
    </svg>
  );
}

/** The "H" on a navy tile — for icon-sized spots (favicon, hub). */
export function LogoMark({ className, inverted }: { className?: string; inverted?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" className={cx("size-8", className)} role="img" aria-label="HandlePay">
      <rect width="64" height="64" rx="16" fill={inverted ? "#ffffff" : "#17134a"} />
      <g transform="translate(16 11) scale(0.3)">
        <path d={H_PATH} transform="translate(-88 -24)" fill={inverted ? "#5b4ff0" : "#a79fff"} />
      </g>
    </svg>
  );
}
