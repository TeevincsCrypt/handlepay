"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Home, Settings, Sparkles, Send, Workflow } from "lucide-react";
import type { ReactNode } from "react";
import { useAccount } from "wagmi";
import { useSession } from "@/hooks/use-session";
import { WalletButton, ConnectOptions } from "./wallet";
import { Card, cx } from "./ui";
import { Logo } from "./logo";
import { ContractsNotice } from "./common";
import { config } from "@/lib/config";

const NAV = [
  { href: "/dashboard", label: "Home", icon: Home },
  { href: "/send", label: "Send", icon: Send },
  { href: "/assistant", label: "Assistant", icon: Sparkles },
  { href: "/automations", label: "Automations", icon: Workflow },
  { href: "/activity", label: "Activity", icon: Activity },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const active = (href: string) => path === href || path.startsWith(href + "/");
  return (
    <div className="app-wash min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-3 left-3 hidden w-60 flex-col rounded-[var(--radius-3xl)] border border-line bg-surface px-3 py-5 shadow-[var(--shadow-card)] lg:flex">
        <Link href="/" className="mb-8 px-4 pt-1" aria-label="HandlePay home">
          <Logo className="h-11" />
        </Link>
        <nav className="space-y-0.5">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cx(
                "flex h-11 items-center gap-3 rounded-2xl px-3.5 text-sm font-medium transition",
                active(href) ? "bg-ink text-white shadow-[0_10px_24px_-14px_rgba(23,19,74,0.9)]" : "text-muted hover:bg-sunken hover:text-ink",
              )}
            >
              <Icon className="size-[18px]" />
              {label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto rounded-2xl bg-gradient-to-br from-[#efeeff] to-[#dcd8ff] p-4 text-xs leading-relaxed text-ink-2">
          <p className="font-semibold text-ink">{config.isTestnet ? "Testnet" : "Beta"}</p>
          {config.networkName} · {config.reactiveName}. {config.isTestnet ? "Test funds only." : "Real funds — start small."}
        </div>
      </aside>

      <div className="lg:pl-[264px]">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between px-4 backdrop-blur-md md:px-8">
          <Link href="/" className="lg:hidden" aria-label="HandlePay home">
            <Logo className="h-9" />
          </Link>
          <div className="hidden lg:block" />
          <WalletButton />
        </header>
        <main className="mx-auto max-w-5xl px-4 pb-28 pt-6 md:px-8 md:pt-8 lg:pb-16">
          <div className="mb-4 empty:hidden">
            <ContractsNotice />
          </div>
          {children}
        </main>
      </div>

      {/* Mobile tab bar */}
      <nav className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-20 grid grid-cols-6 rounded-full border border-line bg-surface/95 p-1.5 shadow-[var(--shadow-pop)] backdrop-blur lg:hidden">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-label={label} className={cx("flex flex-col items-center gap-0.5 rounded-full py-1.5 text-[10px] font-medium transition", active(href) ? "bg-ink text-white" : "text-muted")}>
            <Icon className="size-[18px]" />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

/** Gate a page behind wallet connection + SIWE session, with a friendly explanation. */
export function RequireSession({ children, reason }: { children: ReactNode; reason?: string }) {
  const { isConnected } = useAccount();
  const { signedIn, loading } = useSession();
  if (loading) return null;
  if (signedIn) return <>{children}</>;
  return (
    <Card className="mx-auto max-w-md p-7">
      <h2 className="text-xl font-semibold tracking-tight">{isConnected ? "Sign in to continue" : "Connect your wallet"}</h2>
      <p className="mt-1 text-sm text-muted">
        {reason ?? "HandlePay uses your wallet as your account."} Signing in is a free signature — it never authorizes a payment.
      </p>
      <div className="mt-5">{isConnected ? <WalletButton /> : <ConnectOptions />}</div>
    </Card>
  );
}
