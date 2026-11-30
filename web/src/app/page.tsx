import Link from "next/link";
import {
  Activity,
  ArrowRight,
  AtSign,
  BadgeCheck,
  Bot,
  CalendarClock,
  Coins,
  Gauge,
  Home,
  KeyRound,
  Layers,
  Lock,
  PauseCircle,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Split,
  Workflow,
  Zap,
} from "lucide-react";
import { Logo, LogoMark } from "@/components/logo";
import { PlatformMark } from "@/components/common";
import { Eyebrow } from "@/components/ui";
import { config, addressUrl, reactiveUrl } from "@/lib/config";

/* ------------------------------------------------------------------ helpers */

function PillLink({ href, children, variant = "dark" }: { href: string; children: React.ReactNode; variant?: "dark" | "light" }) {
  const styles = {
    dark: "bg-ink text-white shadow-[0_10px_24px_-12px_rgba(23,19,74,0.8)] hover:bg-ink-2",
    light: "bg-white text-ink shadow-[var(--shadow-card)] hover:bg-white/90",
  };
  return (
    <Link href={href} className={`inline-flex h-12 items-center gap-2 rounded-full px-6 text-[15px] font-medium transition ${styles[variant]}`}>
      {children}
    </Link>
  );
}

function SectionHeading({ eyebrow, title, body, center }: { eyebrow: string; title: React.ReactNode; body?: React.ReactNode; center?: boolean }) {
  return (
    <div className={center ? "mx-auto max-w-2xl text-center" : "max-w-xl"}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="mt-4 text-[32px] font-semibold leading-[1.1] tracking-[-0.03em] md:text-[44px]">{title}</h2>
      {body && <p className="mt-4 text-[17px] leading-relaxed text-muted">{body}</p>}
    </div>
  );
}

/* --------------------------------------------------------------- nav + hero */

function MarketingNav() {
  return (
    <nav className="relative z-10 mx-auto flex h-20 max-w-6xl items-center justify-between px-4 md:px-8">
      <Link href="/" aria-label="HandlePay home">
        <Logo className="h-11" />
      </Link>
      <div className="hidden items-center gap-1 rounded-full border border-white/70 bg-white/70 p-1 text-sm text-ink-2 shadow-[var(--shadow-card)] backdrop-blur md:flex">
        {[
          ["#how", "How it works"],
          ["#automations", "Automations"],
          ["#reactive", "Reactive"],
          ["#security", "Security"],
        ].map(([href, label]) => (
          <a key={href} href={href} className="rounded-full px-4 py-2 transition hover:bg-white hover:text-ink">
            {label}
          </a>
        ))}
      </div>
      <Link href="/dashboard" className="inline-flex h-10 items-center rounded-full bg-lavender-soft px-5 text-sm font-medium text-ink transition hover:bg-lavender">
        Open app
      </Link>
    </nav>
  );
}

/** Product preview — an illustration of the app UI with sample values, not account data. */
function HeroPreview() {
  const nav = [
    [Home, "Home", true],
    [Send, "Send", false],
    [Sparkles, "Assistant", false],
    [Workflow, "Automations", false],
    [Activity, "Activity", false],
    [Settings, "Settings", false],
  ] as const;
  return (
    <div className="relative mx-auto mt-16 max-w-5xl px-2" aria-label="Product preview with sample data">
      <div className="absolute inset-x-16 -top-6 h-20 rounded-t-[28px] bg-white/40" />
      <div className="absolute inset-x-8 -top-3 h-20 rounded-t-[28px] bg-white/60" />
      <div className="relative overflow-hidden rounded-t-[28px] border border-white bg-white/95 shadow-[var(--shadow-glow)]">
        <div className="grid min-h-[360px] grid-cols-[180px_1fr] max-md:grid-cols-1">
          <aside className="border-r border-line p-4 text-left max-md:hidden">
            <Logo className="mb-6 ml-2 h-9" />
            <div className="space-y-1">
              {nav.map(([Icon, label, active]) => (
                <div key={label} className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] ${active ? "bg-ink text-white" : "text-muted"}`}>
                  <Icon className="size-4" /> {label}
                </div>
              ))}
            </div>
          </aside>
          <div className="bg-canvas/60 p-5 text-left">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[15px] font-semibold">Home</p>
                <p className="text-xs text-muted">Your money, your handles, your automations</p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-white">
                <Send className="size-3" /> Send
              </span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-gradient-to-br from-[#efeeff] to-[#dcd8ff] p-4">
                <p className="text-xs text-muted">Available balance</p>
                <p className="tabular mt-1 text-2xl font-semibold tracking-tight">
                  1,250.00 <span className="text-xs font-medium text-muted">USDC</span>
                </p>
                <p className="mt-3 text-[11px] text-muted">{config.networkName}</p>
              </div>
              <div className="rounded-2xl border border-line bg-white p-4">
                <div className="flex items-center justify-between text-xs text-muted">
                  Automation <span className="rounded-full bg-positive-soft px-2 py-0.5 font-medium text-positive">Active</span>
                </div>
                <p className="mt-1 text-sm font-semibold">70 / 20 / 10 split</p>
                <div className="mt-3 flex h-2 overflow-hidden rounded-full">
                  <span className="w-[70%] bg-ink" />
                  <span className="w-[20%] bg-accent" />
                  <span className="w-[10%] bg-lavender" />
                </div>
                <p className="mt-2 text-[11px] text-muted">spending · savings · investments</p>
              </div>
              <div className="rounded-2xl border border-line bg-white p-4">
                <p className="text-xs text-muted">Last payment</p>
                <div className="mt-2 flex items-center gap-2">
                  <PlatformMark platform="farcaster" size={20} />
                  <div>
                    <p className="text-sm font-semibold">@alice</p>
                    <p className="text-[11px] text-positive">+ 100.00 USDC</p>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-muted">Split by Reactive · 3 transfers</p>
              </div>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-[1.4fr_1fr]">
              <div className="rounded-2xl border border-line bg-white p-4">
                <p className="flex items-center gap-1.5 text-xs text-muted">
                  <Sparkles className="size-3.5 text-accent" /> Assistant
                </p>
                <p className="mt-2 ml-auto w-fit rounded-2xl rounded-br-md bg-ink px-3 py-2 text-[13px] text-white">Pay @designer 50 USDC every month.</p>
                <p className="mt-2 text-[13px] text-ink-2">Scheduled payment · 50 USDC → farcaster:@designer · every 30 days · up to 12 payments.</p>
              </div>
              <div className="rounded-2xl border border-line bg-white p-4">
                <p className="text-xs text-muted">Execution path</p>
                <div className="mt-3 space-y-2 text-[12px]">
                  {[`PaymentSent · ${config.networkName}`, `HandlePayReactive · ${config.reactiveName}`, `executeSplit · ${config.networkName}`].map((s, i) => (
                    <div key={s} className="flex items-center gap-2">
                      <span className={`grid size-5 place-items-center rounded-full text-[10px] font-semibold ${i === 1 ? "bg-accent text-white" : "bg-sunken text-ink-2"}`}>{i + 1}</span>
                      {s}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-canvas to-transparent" />
    </div>
  );
}

function Hero() {
  return (
    <section className="wash-lavender relative overflow-hidden">
      <div className="rays pointer-events-none absolute inset-0 opacity-60" />
      <MarketingNav />
      <div className="relative mx-auto max-w-6xl px-4 pt-12 text-center md:px-8 md:pt-20">
        <div className="animate-in">
          <Eyebrow>
            <PlatformMark platform="farcaster" size={14} />
            <PlatformMark platform="telegram" size={14} />
            Pay by handle. Automate with AI.
          </Eyebrow>
          <h1 className="mx-auto mt-6 max-w-4xl text-[42px] font-semibold leading-[1.04] tracking-[-0.035em] sm:text-6xl md:text-[72px]">
            Your social identity is your payment address.
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-ink-2/80">
            Send money through Farcaster and Telegram. Automate payments with AI. Let Reactive handle the execution.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <PillLink href="/onboarding">
              Get Started <ArrowRight className="size-4" />
            </PillLink>
            <PillLink href="/automations" variant="light">
              Explore Automations
            </PillLink>
          </div>
        </div>
        <HeroPreview />
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- built on */

function BuiltOn() {
  const items = [
    { icon: <Zap className="size-4" />, name: "Reactive Network", note: "event-driven execution" },
    { icon: <Layers className="size-4" />, name: config.networkName, note: config.isTestnet ? "testnet" : "mainnet" },
    { icon: <Coins className="size-4" />, name: "USDC", note: "by Circle" },
    { icon: <PlatformMark platform="farcaster" size={16} />, name: "Farcaster", note: "Sign In With Farcaster" },
    { icon: <PlatformMark platform="telegram" size={16} />, name: "Telegram", note: "Bot API" },
    { icon: <Sparkles className="size-4" />, name: "Groq", note: "fast AI inference" },
  ];
  return (
    <section className="mx-auto max-w-6xl px-4 py-16 md:px-8">
      <p className="text-center text-sm font-medium text-ink-2">Built on open infrastructure</p>
      <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
        {items.map((i) => (
          <div key={i.name} className="flex items-center gap-2.5 text-ink sm:justify-center">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-white text-ink shadow-[var(--shadow-card)]">{i.icon}</span>
            <div className="leading-tight">
              <p className="text-sm font-semibold">{i.name}</p>
              <p className="text-[11px] text-muted">{i.note}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-16 h-px bg-line" />
    </section>
  );
}

/* ------------------------------------------------------------ how it works */

function HowItWorks() {
  const steps = [
    {
      n: "01",
      title: "Pay by handle",
      body: "Type farcaster:@alice or telegram:@alice. HandlePay resolves the verified wallet on-chain and shows exactly where the money goes.",
      tint: "from-[#ecebff] to-white",
      art: (
        <div className="rounded-2xl border border-white bg-white p-3 shadow-[var(--shadow-card)]">
          <div className="flex items-center gap-2.5">
            <PlatformMark platform="telegram" size={24} />
            <div className="flex-1">
              <p className="text-sm font-semibold">telegram:@alice</p>
              <p className="flex items-center gap-1 text-[11px] text-positive">
                <BadgeCheck className="size-3" /> Verified · registered on-chain
              </p>
            </div>
          </div>
        </div>
      ),
    },
    {
      n: "02",
      title: "Tell AI what to do",
      body: "Describe a payment or a rule. The AI turns it into a structured instruction, HandlePay validates it, and you approve it in your wallet.",
      tint: "from-[#fdeaf3] to-white",
      art: (
        <div className="space-y-2">
          <p className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-md bg-ink px-3 py-2 text-[13px] text-white">Whenever I receive 100 USDC, send 20 to @alice</p>
          <pre className="w-fit rounded-xl bg-white px-3 py-2 font-mono text-[11px] leading-relaxed text-ink-2 shadow-[var(--shadow-card)]">{`{ "action": "split_incoming",\n  "trigger": "100", "fixed": "20" }`}</pre>
        </div>
      ),
    },
    {
      n: "03",
      title: "Automate payments",
      body: "Split incoming payments or schedule recurring transfers. Reactive Network watches the chain and executes them for you.",
      tint: "from-[#fff0e4] to-white",
      art: (
        <div className="rounded-2xl border border-white bg-white p-3 shadow-[var(--shadow-card)]">
          <p className="text-xs text-muted">Incoming 100 USDC</p>
          <div className="mt-2 space-y-1.5 text-[12px]">
            {[
              ["Spending", "70%", "w-[70%] bg-ink"],
              ["Savings", "20%", "w-[20%] bg-accent"],
              ["Investments", "10%", "w-[10%] bg-lavender"],
            ].map(([l, p, c]) => (
              <div key={l} className="flex items-center gap-2">
                <span className="w-20 text-ink-2">{l}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken">
                  <span className={`block h-full rounded-full ${c}`} />
                </span>
                <span className="tabular w-8 text-right font-medium">{p}</span>
              </div>
            ))}
          </div>
        </div>
      ),
    },
  ];
  return (
    <section id="how" className="mx-auto max-w-6xl px-4 pb-24 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <SectionHeading eyebrow="How it works" title={<>Payments that work<br className="hidden sm:block" /> like messages</>} />
        <p className="max-w-sm text-[15px] leading-relaxed text-muted">No addresses to copy and no reminders to set. Three things, done well — with every step verifiable on-chain.</p>
      </div>
      <div className="mt-12 grid gap-4 md:grid-cols-3">
        {steps.map((s) => (
          <div key={s.n} className={`flex flex-col rounded-[var(--radius-3xl)] border border-line bg-gradient-to-b ${s.tint} p-6`}>
            <span className="w-fit rounded-full bg-white px-3 py-1 text-xs font-medium text-ink-2 shadow-[var(--shadow-card)]">Step {s.n}</span>
            <div className="mb-6 mt-6 min-h-[120px]">{s.art}</div>
            <h3 className="mt-auto text-xl font-semibold tracking-[-0.02em]">{s.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-muted">{s.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ automations */

function Automations() {
  const features: { title: string; body: string; points?: string[] }[] = [
    {
      title: "Automatic splits",
      body: "Every HandlePay payment you receive can be divided across up to five wallets or handles — by percentage or fixed amount.",
      points: ["70/20/10 into spending, savings, investments", "“Send 20 USDC to @alice, keep the rest”"],
    },
    { title: "Scheduled payments", body: "Daily, weekly, every 30 days or a custom interval, triggered by Reactive Network’s native Cron." },
    { title: "Hard limits, on-chain", body: "Per-run, lifetime and daily caps are enforced by the contract. Pause, resume or cancel any time." },
  ];
  return (
    <section id="automations" className="border-y border-line bg-white">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 py-24 md:px-8 lg:grid-cols-[1fr_440px]">
        <div>
          <SectionHeading eyebrow="Set it and forget it" title="Automations that run themselves" body="Configure a rule once. When the condition is met on-chain, it executes — no app open, no reminder, no server cron." />
          <div className="mt-10 space-y-7 border-l-2 border-line">
            {features.map((f, i) => (
              <div key={f.title} className={`-ml-0.5 border-l-2 pl-6 ${i === 0 ? "border-ink" : "border-transparent"}`}>
                <p className="font-semibold">{f.title}</p>
                <p className="mt-1 max-w-md text-[15px] text-muted">{f.body}</p>
                {f.points && (
                  <ul className="mt-2 space-y-1 text-sm text-ink-2">
                    {f.points.map((p, j) => (
                      <li key={p}>
                        {j + 1}. {p}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-[var(--radius-3xl)] bg-gradient-to-br from-[#f1f0ff] to-[#e2deff] p-6 sm:p-8" aria-label="Automation card preview with sample data">
          <div className="rounded-2xl bg-white p-5 shadow-[var(--shadow-pop)]">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <span className="grid size-8 place-items-center rounded-xl bg-ink text-white">
                  <Split className="size-4" />
                </span>
                Split incoming
              </span>
              <span className="rounded-full bg-positive-soft px-2 py-0.5 text-xs font-medium text-positive">Active</span>
            </div>
            <p className="mt-3 text-[13px] text-muted">When you receive ≥ 100 USDC</p>
            <p className="tabular mt-1 text-3xl font-semibold tracking-tight">
              20.00 <span className="text-sm font-medium text-muted">USDC → @alice</span>
            </p>
            <div className="mt-4 h-2 rounded-full bg-sunken">
              <div className="h-2 w-[34%] rounded-full bg-accent" />
            </div>
            <div className="mt-2 flex justify-between text-[11px] text-muted">
              <span>Lifetime cap used</span>
              <span>68 / 200 USDC</span>
            </div>
            <div className="mt-5 flex items-center gap-3 rounded-xl bg-canvas p-3">
              <span className="grid size-9 place-items-center rounded-full border-2 border-accent text-[11px] font-semibold text-accent">3×</span>
              <div className="text-[12px]">
                <p className="font-medium">Runs via Reactive</p>
                <p className="text-muted">Each with origin + callback tx</p>
              </div>
              <PauseCircle className="ml-auto size-5 text-muted" />
            </div>
          </div>
        </div>
      </div>
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 border-t border-line px-4 py-12 md:grid-cols-4 md:px-8">
        {[
          ["2", "Social networks", "Farcaster & Telegram"],
          ["5", "Recipients per split", "percent or fixed"],
          ["~2 min", "Schedule checks", "Reactive Cron"],
          ["0", "Keys held by the AI", "you sign every action"],
        ].map(([v, k, s]) => (
          <div key={k}>
            <p className="tabular text-4xl font-semibold tracking-[-0.03em]">{v}</p>
            <p className="mt-1 text-sm font-medium text-ink-2">{k}</p>
            <p className="text-xs text-muted">{s}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- reactive */

function ReactiveHub() {
  const left = [
    { icon: <PlatformMark platform="farcaster" size={18} />, label: "Farcaster" },
    { icon: <PlatformMark platform="telegram" size={18} />, label: "Telegram" },
    { icon: <Coins className="size-4" />, label: "USDC" },
    { icon: <AtSign className="size-4" />, label: "Handles" },
  ];
  const right = [
    { icon: <Zap className="size-4" />, label: "Reactive" },
    { icon: <CalendarClock className="size-4" />, label: "Cron" },
    { icon: <Sparkles className="size-4" />, label: "AI assistant" },
    { icon: <Bot className="size-4" />, label: "Telegram bot" },
  ];
  const tile = (t: { icon: React.ReactNode; label: string }, opacity: number, hideSm: boolean) => (
    <div
      key={t.label}
      title={t.label}
      aria-label={t.label}
      className={`size-12 place-items-center rounded-2xl border border-white bg-white/90 text-ink shadow-[var(--shadow-card)] max-sm:size-10 ${hideSm ? "hidden sm:grid" : "grid"}`}
      style={{ opacity }}
    >
      {t.icon}
    </div>
  );
  return (
    <section id="reactive" className="wash-lavender relative overflow-hidden py-24">
      <div className="rays pointer-events-none absolute inset-0 opacity-70" />
      <div className="relative px-4">
        <SectionHeading
          center
          eyebrow="Powered by Reactive Network"
          title="Connect your social graph to on-chain execution"
          body={`A reactive contract on ${config.reactiveName} subscribes to HandlePay events on ${config.networkName} and calls back into your automations — authenticated, capped and verifiable.`}
        />
        <div className="mt-8 flex justify-center">
          <PillLink href={config.reactive ? reactiveUrl() : "#how"}>View the reactive contract</PillLink>
        </div>
        <div className="mt-14 flex items-center justify-center gap-3 sm:gap-5">
          {left.map((t, i) => tile(t, 0.45 + (i / (left.length - 1)) * 0.55, i < 2))}
          <div className="hub-glow mx-2 grid size-28 shrink-0 place-items-center rounded-full bg-gradient-to-b from-[#8f86ff] to-[#5b4ff0] sm:mx-6 sm:size-36">
            <div className="grid size-20 place-items-center rounded-3xl bg-white shadow-[var(--shadow-pop)] sm:size-24">
              <LogoMark className="size-10 sm:size-12" />
            </div>
          </div>
          {right.map((t, i) => tile(t, 1 - (i / (right.length - 1)) * 0.55, i >= 2))}
        </div>
        <ol className="mx-auto mt-16 grid max-w-5xl gap-3 md:grid-cols-3">
          {[
            ["Origin", `Someone pays you through HandlePay. The router emits PaymentSent on ${config.networkName}.`],
            ["Reactive", "HandlePayReactive matches it against a mirror of your rules and emits a Callback."],
            ["Callback", "HandlePayAutomation verifies the callback proxy and that the request came from HandlePay’s reactive contract, re-checks every cap, then pays out."],
          ].map(([t, b], i) => (
            <li key={t} className="rounded-2xl border border-white bg-white/80 p-5 backdrop-blur">
              <span className={`grid size-7 place-items-center rounded-full text-xs font-semibold text-white ${i === 1 ? "bg-accent" : "bg-ink"}`}>{i + 1}</span>
              <p className="mt-3 font-semibold">{t}</p>
              <p className="mt-1 text-sm text-muted">{b}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- why choose */

type Feature = { icon: React.ReactNode; t: string; b: string };

function FeatureColumn({ items }: { items: Feature[] }) {
  return (
    <div className="space-y-10">
      {items.map((f) => (
        <div key={f.t}>
          <span className="grid size-9 place-items-center rounded-xl bg-accent-soft text-accent">{f.icon}</span>
          <p className="mt-3 font-semibold">{f.t}</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">{f.b}</p>
        </div>
      ))}
    </div>
  );
}

function WhyHandlePay() {
  const left: Feature[] = [
    { icon: <ShieldCheck className="size-4" />, t: "Verified identities", b: "Linked only after Sign In With Farcaster or a one-time Telegram challenge." },
    { icon: <Gauge className="size-4" />, t: "Event-driven execution", b: "Reactive reacts to on-chain events as they land — no polling servers." },
    { icon: <KeyRound className="size-4" />, t: "Non-custodial", b: "Funds stay in your wallet until a rule you signed executes." },
  ];
  const right: Feature[] = [
    { icon: <Lock className="size-4" />, t: "Capped allowances", b: "Automations can never spend beyond the caps the contract enforces." },
    { icon: <Sparkles className="size-4" />, t: "AI proposes, you sign", b: "The assistant only drafts structured actions. Your wallet approves." },
    { icon: <PauseCircle className="size-4" />, t: "Pause anytime", b: "Pause, cancel or revoke every automation instantly, on-chain." },
  ];
  return (
    <section id="security" className="mx-auto max-w-6xl px-4 py-24 md:px-8">
      <SectionHeading center eyebrow="Why HandlePay" title="You stay in control" body="Social convenience without giving up custody, limits or verifiability." />
      <div className="mt-16 grid items-center gap-12 lg:grid-cols-[1fr_380px_1fr]">
        <FeatureColumn items={left} />
        <div className="rounded-[var(--radius-3xl)] bg-gradient-to-b from-[#eeedff] to-[#dedaff] p-6" aria-label="Payment preview with sample data">
          <div className="rounded-2xl bg-white p-4 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-3">
              <PlatformMark platform="telegram" size={32} />
              <div className="flex-1">
                <p className="text-sm font-semibold">Payment received</p>
                <p className="text-xs text-muted">from telegram:@bob</p>
              </div>
              <span className="text-sm font-semibold text-positive">+100.00</span>
            </div>
          </div>
          <div className="mt-3 rounded-2xl bg-white p-5 shadow-[var(--shadow-pop)]">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span className="grid size-7 place-items-center rounded-full bg-accent text-white">
                <Workflow className="size-3.5" />
              </span>
              Split executed
            </p>
            <p className="tabular mt-4 text-4xl font-semibold tracking-tight">
              100<span className="text-faint">.00</span>{" "}
              <span className="rounded-full bg-accent-soft px-2 py-0.5 align-middle text-xs font-medium text-accent-strong">USDC</span>
            </p>
            <div className="mt-4 space-y-2 text-[13px]">
              {[
                ["@alice", "20.00"],
                ["savings", "16.00"],
                ["You keep", "64.00"],
              ].map(([a, b]) => (
                <div key={a} className="flex justify-between">
                  <span className="text-muted">{a}</span>
                  <span className="tabular font-medium">{b}</span>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[11px] text-muted">Origin tx → Reactive → callback tx</p>
          </div>
        </div>
        <FeatureColumn items={right} />
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- cta+footer */

function Cta() {
  return (
    <section className="mx-auto max-w-6xl px-4 pb-20 md:px-8">
      <div className="relative overflow-hidden rounded-[var(--radius-3xl)] bg-ink px-6 py-16 text-center text-white md:px-16">
        <div className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-accent/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-16 size-72 rounded-full bg-[#8f86ff]/30 blur-3xl" />
        <h2 className="relative mx-auto max-w-2xl text-[32px] font-semibold leading-tight tracking-[-0.03em] md:text-[44px]">Get paid by your handle in under a minute.</h2>
        <p className="relative mx-auto mt-4 max-w-lg text-white/65">Connect a wallet, link Farcaster or Telegram, and you&apos;re ready.{config.isTestnet ? " Testnet only — no real funds." : " Now in beta on " + config.networkName + "."}</p>
        <div className="relative mt-8 flex flex-wrap justify-center gap-3">
          <PillLink href="/onboarding" variant="light">
            Get Started <ArrowRight className="size-4" />
          </PillLink>
          <Link href="/assistant" className="inline-flex h-12 items-center gap-2 rounded-full border border-white/20 px-6 text-[15px] font-medium hover:bg-white/5">
            <Sparkles className="size-4" /> Try the assistant
          </Link>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  const links = [
    config.router && ["Router", addressUrl(config.router)],
    config.automation && ["Automation", addressUrl(config.automation)],
    config.registry && ["Registry", addressUrl(config.registry)],
    config.reactive && ["Reactive contract", reactiveUrl()],
  ].filter(Boolean) as [string, string][];
  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-muted md:px-8">
        <Logo className="h-9" />
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {links.map(([l, h]) => (
            <a key={l} className="hover:text-ink" href={h} target="_blank" rel="noreferrer">
              {l}
            </a>
          ))}
          <span>{config.isTestnet ? "Testnet only" : `Beta on ${config.networkName}`} · Built for the Reactive Omni Buildathon</span>
        </div>
      </div>
    </footer>
  );
}

export default function Landing() {
  return (
    <div className="min-h-dvh bg-canvas">
      <Hero />
      <BuiltOn />
      <HowItWorks />
      <Automations />
      <ReactiveHub />
      <WhyHandlePay />
      <Cta />
      <Footer />
    </div>
  );
}
