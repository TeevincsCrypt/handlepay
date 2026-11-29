import { clsx as cx } from "clsx";
import { H_PATH, WORDMARK_PATH } from "./logo-paths";

const H_TINT = "#a79fff";

/** Compact mark: the brush "H" on a navy tile (favicon, avatars, hub). */
export function LogoMark({ className, inverted }: { className?: string; inverted?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" className={cx("size-8", className)} role="img" aria-label="HandlePay">
      <rect width="64" height="64" rx="16" fill={inverted ? "#ffffff" : "#17134a"} />
      <g transform="translate(16 11) scale(0.3)">
        <path d={H_PATH} transform="translate(-88 -24)" fill={inverted ? "#5b4ff0" : H_TINT} />
      </g>
    </svg>
  );
}

/** Full logo: hand-lettered "HandlePay" over the brush "H". Height-driven; width follows. */
export function Logo({ inverted, className }: { inverted?: boolean; className?: string }) {
  return (
    <svg viewBox="37 23 204 144" className={cx("h-12 w-auto", className)} role="img" aria-label="HandlePay">
      <path d={H_PATH} fill={inverted ? "rgba(167,159,255,0.55)" : H_TINT} />
      <path d={WORDMARK_PATH} fill={inverted ? "#ffffff" : "#17134a"} />
    </svg>
  );
}
