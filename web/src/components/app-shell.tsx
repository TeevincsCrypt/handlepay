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
    <div className="min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-line bg-surface/60 px-3 py-5 backdrop-blur lg:flex">
        <Link href="/" className="mb-8 px-3">
          <Logo />
        </Link>
        <nav className="space-y-0.5">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cx(
                "flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition",
                active(href) ? "bg-ink text-white" : "text-ink-2 hover:bg-sunken",
              )}
            >
              <Icon className="size-[18px]" />
              {label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto rounded-xl bg-sunken/70 p-3 text-xs leading-relaxed text-muted">
          Ethereum Sepolia · Reactive Lasna
          <br />
          Testnet funds only.
        </div>
      </aside>

      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-canvas/85 px-4 backdrop-blur md:px-8">
          <Link href="/" className="lg:hidden">
            <Logo />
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
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-6 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className={cx("flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-medium", active(href) ? "text-ink" : "text-faint")}>
            <Icon className="size-5" />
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
    <Card className="mx-auto max-w-md p-6">
      <h2 className="text-lg font-semibold tracking-tight">{isConnected ? "Sign in to continue" : "Connect your wallet"}</h2>
      <p className="mt-1 text-sm text-muted">
        {reason ?? "HandlePay uses your wallet as your account."} Signing in is a free signature — it never authorizes a payment.
      </p>
      <div className="mt-5">{isConnected ? <WalletButton /> : <ConnectOptions />}</div>
    </Card>
  );
}
