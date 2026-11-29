import { clsx as cx } from "clsx";

export function LogoMark({ className, inverted }: { className?: string; inverted?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className={cx("size-7", className)} aria-hidden>
      <rect width="32" height="32" rx="9" fill={inverted ? "#ffffff" : "#0b0d12"} />
      <path d="M10.5 9v14M21.5 9v8M10.5 16h11" stroke={inverted ? "#0b0d12" : "#ffffff"} strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <circle cx="21.5" cy="23" r="2.4" fill="#0f8a5f" />
    </svg>
  );
}

export function Logo({ inverted }: { inverted?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark inverted={inverted} />
      <span className={cx("text-[17px] font-semibold tracking-tight", inverted ? "text-white" : "text-ink")}>HandlePay</span>
    </span>
  );
}
