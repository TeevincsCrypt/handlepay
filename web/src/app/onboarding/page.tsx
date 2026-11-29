"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { useAccount } from "wagmi";
import { Logo } from "@/components/logo";
import { WalletButton, ConnectOptions } from "@/components/wallet";
import { IdentitySection } from "@/components/identity";
import { Button, Card, cx } from "@/components/ui";
import { useSession } from "@/hooks/use-session";
import { shortAddress } from "@/lib/handles";

export default function Onboarding() {
  const { isConnected, address } = useAccount();
  const { signedIn, me } = useSession();
  const hasIdentity = (me?.identities?.length ?? 0) > 0;

  return (
    <div className="app-wash min-h-dvh">
      <header className="mx-auto flex h-20 max-w-5xl items-center justify-between px-4 md:px-8">
        <Link href="/" aria-label="HandlePay home">
          <Logo className="h-16" />
        </Link>
        <WalletButton />
      </header>
      <main className="mx-auto max-w-2xl px-4 py-10 md:py-14">
        <span className="inline-flex rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-2 shadow-[var(--shadow-card)]">Get started</span>
        <h1 className="mt-4 text-[34px] font-semibold tracking-[-0.03em]">Set up HandlePay</h1>
        <p className="mt-2 text-muted">Connect a wallet, then link Farcaster, Telegram or both. You can skip either and come back any time.</p>

        <ol className="mt-10 space-y-4">
          <Step n={1} done={signedIn} title="Connect your wallet" subtitle={signedIn ? `Signed in as ${shortAddress(address)}` : "Your wallet is your HandlePay account."}>
            {!signedIn && (
              <div className="max-w-xs">
                {isConnected ? <WalletButton /> : <ConnectOptions />}
                <p className="mt-2 text-xs text-muted">Signing in is a free message signature. It can&apos;t move funds.</p>
              </div>
            )}
          </Step>

          <Step n={2} done={hasIdentity} title="Link a social identity" subtitle="People will pay you by these handles. farcaster:@you and telegram:@you are separate identities." disabled={!signedIn}>
            {signedIn && (
              <div className="space-y-4">
                <IdentitySection platform="farcaster" title="Farcaster" description="Sign in with Farcaster. Your connected wallet must be a verified address on the account." />
                <IdentitySection platform="telegram" title="Telegram" description="Confirm ownership through the HandlePay bot with a one-time link." />
              </div>
            )}
          </Step>

          <Step n={3} done={false} title="Start paying" subtitle="Send by handle or ask the assistant to set up an automation." disabled={!signedIn}>
            {signedIn && (
              <div className="flex flex-wrap gap-2">
                <Button href="/send">Send a payment</Button>
                <Button href="/assistant" variant="secondary">
                  Open the assistant
                </Button>
                <Button href="/dashboard" variant="ghost">
                  Go to dashboard
                </Button>
              </div>
            )}
          </Step>
        </ol>
      </main>
    </div>
  );
}

function Step({ n, title, subtitle, done, disabled, children }: { n: number; title: string; subtitle: string; done: boolean; disabled?: boolean; children?: React.ReactNode }) {
  return (
    <li>
      <Card className={cx("p-5 md:p-6", disabled && "opacity-55")}>
        <div className="flex gap-4">
          <span className={cx("grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold", done ? "bg-positive text-white" : "bg-ink text-white")}>
            {done ? <Check className="size-4" /> : n}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold tracking-tight">{title}</h2>
            <p className="mt-0.5 text-sm text-muted">{subtitle}</p>
            {children && <div className="mt-5">{children}</div>}
          </div>
        </div>
      </Card>
    </li>
  );
}
