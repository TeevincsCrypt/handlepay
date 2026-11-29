import Link from "next/link";
import { ArrowRight, AtSign, Lock, PauseCircle, ShieldCheck, Sparkles, Split, Workflow } from "lucide-react";
import { Logo } from "@/components/logo";
import { PlatformMark } from "@/components/common";
import { config, addressUrl, reactiveUrl } from "@/lib/config";

export default function Landing() {
  return (
    <div className="min-h-dvh bg-canvas">
      {/* ---------------------------------------------------------------- hero */}
      <section className="bg-night text-white">
        <div className="mx-auto max-w-6xl px-4 md:px-8">
          <nav className="flex h-16 items-center justify-between">
            <Logo inverted />
            <div className="flex items-center gap-1 text-sm">
              <a href="#how" className="hidden rounded-lg px-3 py-2 text-white/70 hover:text-white sm:block">How it works</a>
              <a href="#reactive" className="hidden rounded-lg px-3 py-2 text-white/70 hover:text-white sm:block">Reactive</a>
              <Link href="/dashboard" className="rounded-xl bg-white px-4 py-2 font-medium text-ink hover:bg-white/90">Open app</Link>
            </div>
          </nav>

          <div className="grid items-center gap-12 pb-20 pt-14 md:pt-20 lg:grid-cols-[1.1fr_1fr] lg:pb-28">
            <div className="animate-in">
              <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/70">
                <span className="size-1.5 rounded-full bg-[#34d399]" /> Live on Ethereum Sepolia + Reactive Lasna
              </p>
              <h1 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-5xl md:text-[60px]">
                Your social identity is your payment address.
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/65">
                Send money through Farcaster and Telegram. Automate payments with AI. Let Reactive handle the execution.
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <Link href="/onboarding" className="inline-flex h-12 items-center gap-2 rounded-xl bg-white px-5 text-[15px] font-medium text-ink hover:bg-white/90">
                  Get Started <ArrowRight className="size-4" />
                </Link>
                <Link href="/automations" className="inline-flex h-12 items-center rounded-xl border border-white/15 px-5 text-[15px] font-medium text-white hover:bg-white/5">
                  Explore Automations
                </Link>
              </div>
            </div>

            {/* product preview — an illustration of the interface, not account data */}
            <div className="relative lg:mb-12" aria-label="Product preview">
              <div className="rounded-[22px] border border-white/10 bg-night-2 p-2 shadow-2xl">
                <div className="rounded-2xl bg-canvas p-5 text-ink">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted">Send</p>
                  <div className="mt-3 flex items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-3">
                    <PlatformMark platform="farcaster" size={22} />
                    <div className="flex-1">
                      <p className="text-sm font-medium">farcaster:@alice</p>
                      <p className="text-xs text-accent-strong">Verified wallet · Sepolia</p>
                    </div>
                  </div>
                  <p className="tabular mt-5 text-4xl font-semibold tracking-tight">
                    25.00 <span className="text-lg font-medium text-muted">USDC</span>
                  </p>
                  <div className="mt-5 h-11 rounded-xl bg-ink text-center text-sm font-medium leading-[44px] text-white">Review payment</div>
                </div>
              </div>
              <div className="absolute -bottom-20 -left-4 hidden w-72 rounded-2xl border border-line bg-surface p-4 text-ink shadow-[var(--shadow-pop)] sm:block md:-left-10">
                <div className="flex items-center gap-2 text-xs font-medium text-muted">
                  <Sparkles className="size-3.5 text-accent" /> Assistant
                </div>
                <p className="mt-2 text-sm">“Whenever I receive 100 USDC, send 20 USDC to @alice and keep the rest.”</p>
                <div className="mt-3 flex items-center gap-1.5 text-[11px] text-muted">
                  <span className="rounded-md bg-sunken px-1.5 py-0.5">PaymentSent</span>→
                  <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-accent-strong">Reactive</span>→
                  <span className="rounded-md bg-sunken px-1.5 py-0.5">executeSplit</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------- three steps */}
      <section id="how" className="mx-auto max-w-6xl px-4 py-20 md:px-8 md:py-28">
        <h2 className="max-w-2xl text-3xl font-semibold tracking-tight md:text-4xl">Payments that work like messages.</h2>
        <p className="mt-3 max-w-2xl text-lg text-muted">No addresses to copy. No reminders to set. Three things, done well.</p>
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {[
            { icon: AtSign, title: "Pay by handle", body: "Type farcaster:@alice or telegram:@alice. HandlePay resolves the verified wallet on-chain and shows you exactly where the money goes." },
            { icon: Sparkles, title: "Tell AI what to do", body: "“Pay @designer 50 USDC every month.” Claude turns it into a structured rule, HandlePay validates it, and you approve it in your wallet." },
            { icon: Workflow, title: "Automate payments", body: "Split incoming payments 70/20/10 or schedule recurring transfers. Reactive Network watches the chain and executes them for you." },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-2xl border border-line bg-surface p-6">
              <div className="grid size-10 place-items-center rounded-xl bg-ink text-white">
                <Icon className="size-5" />
              </div>
              <h3 className="mt-5 text-lg font-semibold tracking-tight">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* -------------------------------------------------------------- reactive */}
      <section id="reactive" className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 md:px-8 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-sm font-medium text-accent-strong">Set it and forget it</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight md:text-4xl">Reactive Network does the remembering.</h2>
            <p className="mt-4 text-lg leading-relaxed text-muted">
              A reactive contract on Reactive Network subscribes to HandlePay events on Ethereum. When a payment lands that matches your rule — or a schedule comes due — it sends an
              authenticated callback that executes the split on-chain, within the limits you signed.
            </p>
          </div>
          <ol className="space-y-3">
            {[
              ["Origin", "Someone pays you through HandlePay. The router emits PaymentSent on Sepolia."],
              ["Reactive", "HandlePayReactive on Lasna matches it against a mirror of your rules and emits a Callback."],
              ["Callback", "HandlePayAutomation verifies the callback proxy and ReVM ID, re-checks every cap, then distributes the USDC."],
            ].map(([t, b], i) => (
              <li key={t} className="flex gap-4 rounded-2xl border border-line bg-canvas p-5">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold text-white">{i + 1}</span>
                <div>
                  <p className="font-semibold">{t}</p>
                  <p className="mt-0.5 text-[15px] text-muted">{b}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* -------------------------------------------------------------- security */}
      <section className="mx-auto max-w-6xl px-4 py-20 md:px-8">
        <h2 className="text-3xl font-semibold tracking-tight">You stay in control.</h2>
        <div className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: ShieldCheck, t: "Verified identities", b: "Handles are linked only after Farcaster sign-in or a one-time Telegram challenge." },
            { icon: Lock, t: "Capped allowances", b: "Automations can only spend within per-run, lifetime and daily caps enforced by the contract." },
            { icon: Sparkles, t: "AI proposes, you sign", b: "The assistant never holds keys. Every action is a preview until your wallet signs it." },
            { icon: PauseCircle, t: "Pause anytime", b: "Pause, cancel or revoke any automation instantly — on-chain." },
          ].map(({ icon: Icon, t, b }) => (
            <div key={t}>
              <Icon className="size-5 text-accent" />
              <p className="mt-3 font-semibold">{t}</p>
              <p className="mt-1 text-[15px] text-muted">{b}</p>
            </div>
          ))}
        </div>
        <div className="mt-14 flex flex-wrap items-center gap-3">
          <Link href="/onboarding" className="inline-flex h-12 items-center gap-2 rounded-xl bg-ink px-5 text-[15px] font-medium text-white hover:bg-ink-2">
            Get Started <ArrowRight className="size-4" />
          </Link>
          <Link href="/assistant" className="inline-flex h-12 items-center gap-2 rounded-xl border border-line bg-surface px-5 text-[15px] font-medium hover:border-line-strong">
            <Split className="size-4" /> Try the assistant
          </Link>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-muted md:px-8">
          <Logo />
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            {config.router && <a className="hover:text-ink" href={addressUrl(config.router)} target="_blank" rel="noreferrer">Router</a>}
            {config.automation && <a className="hover:text-ink" href={addressUrl(config.automation)} target="_blank" rel="noreferrer">Automation</a>}
            {config.registry && <a className="hover:text-ink" href={addressUrl(config.registry)} target="_blank" rel="noreferrer">Registry</a>}
            {config.reactive && <a className="hover:text-ink" href={reactiveUrl()} target="_blank" rel="noreferrer">Reactive contract</a>}
            <span>Testnet only · Built for the Reactive Omni Buildathon</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
