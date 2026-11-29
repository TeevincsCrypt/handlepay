import { clsx as cx } from "clsx";

/** HandlePay mark: an "H" whose right stroke resolves into a payment dot. */
export function LogoMark({ className, inverted }: { className?: string; inverted?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className={cx("size-7", className)} aria-hidden>
      <rect width="32" height="32" rx="10" fill={inverted ? "#ffffff" : "#17134a"} />
      <path d="M10.5 9v14M21.5 9v8M10.5 16h11" stroke={inverted ? "#17134a" : "#ffffff"} strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <circle cx="21.5" cy="23" r="2.5" fill="#8b83ff" />
    </svg>
  );
}

export function Logo({ inverted, className }: { inverted?: boolean; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2", className)}>
      <LogoMark inverted={inverted} />
      <span className={cx("text-[17px] font-semibold tracking-[-0.02em]", inverted ? "text-white" : "text-ink")}>HandlePay</span>
    </span>
  );
}
