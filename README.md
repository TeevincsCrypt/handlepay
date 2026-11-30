# HandlePay

**Your social identity is your payment address.**

HandlePay lets people send, split and schedule USDC payments using verified **Farcaster** and **Telegram** handles instead of wallet addresses. An **AI assistant (powered by Groq)** turns plain-English instructions into structured, validated payment rules, and **Reactive Network** watches the chain and executes those rules through authenticated callbacks — set it once and forget it.

Built for the [Reactive Omni Buildathon 2026](https://dorahacks.io/hackathon/reactive-omni-buildathon/detail) — tracks: **Reactive Meets AI** and **Set It and Forget It**.

> Deployment status, real addresses and transaction hashes: see [`BUILD_STATUS.md`](./BUILD_STATUS.md).

---

## What it does

| | |
|---|---|
| **Pay by handle** | Type `farcaster:@alice` or `telegram:@alice`. The handle is resolved **on-chain** in `HandleRegistry` to a wallet that was verified for that account. `farcaster:@alice` and `telegram:@alice` are different identities. |
| **AI assistant** | “Whenever I receive 100 USDC, send 20 USDC to @alice and keep the rest.” → the model (via Groq) returns a strict JSON instruction → the server resolves handles, checks amounts, percentages, balances and caps → you review a preview → you sign. The AI never holds keys or signs anything. |
| **Automatic splits** | “Split every payment I receive 70/20/10 into spending, savings and investments.” Triggered by a real on-chain `PaymentSent` event, detected by Reactive Network, executed by a callback. |
| **Scheduled payments** | “Pay @designer 50 USDC every month.” Driven by Reactive Network’s native **Cron** events; due-ness is enforced on-chain. |
| **Telegram bot** | `/link`, `/balance`, `/pay @alice 5`, `/automations`, natural-language instructions and payment notifications. Money actions always open a preview you sign in HandlePay. |

## Architecture (Reactive Omni)

```
        Base / Ethereum (origin + destination)                    Reactive Network (mainnet 1597)
 ┌───────────────────────────────────────────────────────┐      ┌───────────────────────────────┐
 │ HandleRegistry      verified handle → wallet          │      │ HandlePayReactive             │
 │                     (EIP-712 attestation + tx from    │      │  SYSTEM.subscribe(...):       │
 │                      the wallet itself)               │      │   • PaymentSent  ─────────────┼──┐
 │                                                       │      │   • RuleSync     ─────────────┼─┐│
 │ HandlePayRouter     pay(handle) ── emits PaymentSent ─┼─────▶│   • Cron100 (legacy address)  │ ││
 │                                                       │      │  react() onlySystem: mirrors  │ ││
 │ HandlePayAutomation rules, caps, allowance-funded     │      │  rules, evaluates triggers,   │ ││
 │   createSplitRule / createScheduledRule  ── RuleSync ─┼─────▶│  SYSTEM.requestCallbackV_1_0  │ ││
 │   executeSplit / executeScheduled  ◀── callback proxy ┼──────┤                               │ ││
 │   (onlyServiceProvider + onlyCallbackSender, caps)    │      └───────────────────────────────┘ ││
 └───────────────────────────────────────────────────────┘                                        ││
```

Built on the current **Reactive Omni** model and the official [`reactive-lib-omni`](https://github.com/Reactive-Network/reactive-lib-omni) (vendored unmodified in `contracts/lib/reactive-lib-omni`).

1. **Origin event** — someone pays you through `HandlePayRouter`; it records the payment and emits `PaymentSent(paymentId, from, to, token, amount, …)`.
2. **Reactive** — the system contract (`0x8888…8888`) calls `HandlePayReactive.react()` (guarded by `onlySystem`). It looks up your mirrored split rules (kept in sync from `RuleSync` events) and calls `SYSTEM.requestCallbackV_1_0({chainId, recipient: HandlePayAutomation, gasLimit, payload: executeSplit(address(0), ruleId, paymentId)})`.
3. **Callback** — Reactive's callback proxy calls `HandlePayAutomation.executeSplit`, with the first argument replaced by the requesting reactive contract's address. The contract checks the caller is the callback proxy (`onlyServiceProvider`) and the injected address is HandlePayReactive (`onlyCallbackSender`), re-reads the payment from the router (so a callback can't invent a payment), rejects duplicates, enforces per-execution / lifetime / daily / platform caps and pulls the split from your wallet using the **capped allowance** you granted — atomically (no partial splits).
4. The destination emits `RuleSync` again, which flows back into the reactive mirror (a closed loop).

**Scheduled payments** use Reactive's **Cron** events (default `Cron100` ≈ every 100 s, emitted from the legacy system address `0x…fffFfF`). On each tick the reactive contract requests `executeScheduled(address(0), [due rule ids])` for rules its mirror considers due (with in-flight throttling and retry). The destination enforces `block.timestamp >= nextExecution`, advances the schedule, and never back-pays missed periods. No off-chain timer is involved.

**Deployment order (Omni):** Registry → Router → HandlePayReactive → HandlePayAutomation(callbackProxy, reactive) → `HandlePayReactive.setAutomation(automation)`. `contracts/script/deploy.sh` does all of it.

### Security model

- Identities: a handle is never trusted because it exists. Farcaster = Sign In With Farcaster (custody / auth-address signature, verified against the IdRegistry) **and** the connected wallet must be one of the FID’s verified addresses (Neynar) or its custody address. Telegram = one-time, 10-minute, single-use deep-link code delivered to the bot by Telegram (webhook authenticated with `secret_token`). Only then does the backend sign an EIP-712 attestation, which `HandleRegistry.register` accepts **only when sent by the attested wallet**.
- Funds: non-custodial. Automations spend through an ERC-20 allowance equal to `requiredAllowance()` (sum of the remaining caps of your rules) — never unlimited.
- Callbacks: `onlyServiceProvider` (callback proxy) + `onlyCallbackSender` (injected address = HandlePayReactive, immutable), replay/duplicate protection per `(ruleId, paymentId)`, schedule due-ness on-chain, `nonReentrant`, `SafeERC20`, owner emergency pause and platform cap.
- AI: structured outputs only (`InstructionSchema`), deterministic server validation (`web/src/lib/server/plan.ts`), and contract-level validation again. The model can’t execute anything.
- Users can pause, resume, cancel, `pauseAll`, set a daily limit, and revoke allowances from Settings.

## Repository layout

```
contracts/   Foundry project — HandleRegistry, HandlePayRouter, HandlePayAutomation (callback), HandlePayReactive
  test/      58 tests incl. end-to-end origin → react() → Callback → destination simulation
  script/    deploy.sh (Sepolia + Lasna) and demo-split.sh (live proof, records tx hashes)
web/         Next.js 15 app (App Router, Tailwind 4, wagmi/viem) + API routes + Telegram bot webhook
supabase/    schema.sql
```

## Networks and addresses

One setting selects the network: `NETWORK` in `contracts/.env` and `NEXT_PUBLIC_NETWORK` in the web app.

| `NETWORK` | Origin & destination | Reactive | Funds |
|---|---|---|---|
| `base` (recommended) | Base mainnet (8453) | Reactive mainnet (1597) | real |
| `ethereum` | Ethereum mainnet (1) | Reactive mainnet (1597) | real |
| `sepolia` | Ethereum Sepolia (11155111) | Reactive Lasna (5318007) | testnet |

- **USDC:** Circle's native USDC for the chosen network, copied from https://developers.circle.com/stablecoins/usdc-contract-addresses (`deploy.sh` checks the symbol and 6 decimals). Sepolia default: `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`.
- **Callback proxies** (from https://dev.reactive.network → Origins & Destinations, built into `deploy.sh`): Base `0xCc780DdE33f56f55dE778D42c930959374a4a068`, Ethereum `0xFCE1F192F489c988392aBC16E91e359d540d94Fe`, Sepolia `0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4`. `deploy.sh` refuses an address with no code.
- **Reactive system contract (Omni):** `0x8888888888888888888888888888888888888888`; Cron events come from the legacy address `0x0000000000000000000000000000000000fffFfF`.
- **Mainnet guard rails:** owner-only emergency `pause()` on the router and automation contracts (users can still cancel their rules), and `setPlatformMaxPerExecution` (beta cap per automation run). `deploy.sh` requires typing `mainnet` before spending real funds.

## Running it

> **Owner checklist:** step-by-step setup (Vercel variables, Supabase, Groq, wallets, deploy, Telegram, Farcaster, submission) is in [`docs/SETUP_GUIDE.md`](./docs/SETUP_GUIDE.md).

### 1. Contracts

```bash
cd contracts
npm install                      # OpenZeppelin
forge test
cp .env.example .env             # set NETWORK, DEPLOYER_PRIVATE_KEY, VERIFIER_ADDRESS, USDC_ADDRESS
./script/deploy.sh               # deploys 3 contracts on the origin chain + 1 on Reactive, writes deployments/<NETWORK>.json
```

The deployer needs native gas on the origin chain and REACT on Reactive Network (testnet: send Sepolia ETH to the Lasna faucet `0x9b9BB25f1A81078C544C829c5EB7822d747Cf434`, 1 ETH → 100 lREACT). The deployer key owns every contract (pause, caps, linking).

`lib/reactive-lib-omni` is the official Reactive Omni library, vendored unmodified; `lib/forge-std` is a minimal API-compatible subset. See the READMEs in those folders for installing upstream.

Live proof of Workflow A (creates a real 70/20/10 rule, pays 1 USDC, waits for the Reactive callback, records every tx hash):

```bash
./script/demo-split.sh
```

### 2. Web app

```bash
cd web
npm install
npm run abi                      # (re)export ABIs from contracts/out
cp .env.example .env.local       # fill in addresses from deploy.sh + secrets
npm run dev
```

Required server variables: `SESSION_SECRET`, `ATTESTER_PRIVATE_KEY` (its address = `VERIFIER_ADDRESS`), `GROQ_API_KEY`. Recommended: `NEYNAR_API_KEY`, Supabase (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, run `supabase/schema.sql`). Without Supabase, local dev stores data in `web/.data/db.json`; production refuses to start without a database.

### 3. Telegram bot

1. Create a bot with [@BotFather](https://t.me/BotFather); set `TELEGRAM_BOT_TOKEN`, `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`, and a random `TELEGRAM_WEBHOOK_SECRET`.
2. Deploy the web app to an https URL (`NEXT_PUBLIC_APP_URL`), then `npm run telegram:set-webhook`.
3. Notifications: `web/vercel.json` runs `GET /api/cron/telegram-notify` once a day (the Vercel Hobby limit). For faster notifications, call it from any external scheduler every few minutes with `Authorization: Bearer $CRON_SECRET` (it only looks at the last ~600 blocks, so a daily run misses older events).

## AI details

- Provider: [Groq](https://console.groq.com) via `groq-sdk`. Model `openai/gpt-oss-120b` by default (`GROQ_MODEL` to change), low reasoning effort, temperature 0.
- Output: Groq Structured Outputs (`response_format: json_schema`) generated from the Zod `InstructionSchema`; models without that feature fall back to JSON mode with the schema in the prompt. Every reply is validated with Zod (one corrective retry), then by `plan.ts`, then by the contracts.
- Context sent to the model: today’s date, USDC balance, linked handles, saved wallet labels and automation names — never keys or secrets.
- Every instruction is stored (`ai_instructions`) with its validation result and the approving transaction hash.

## Demo script (≤ 3 min)

1. Landing → Get Started → connect wallet → Sign in (SIWE).
2. Link Farcaster (QR) and Telegram (bot deep link) → Register on-chain.
3. Send 5 USDC to `telegram:@friend` → receipt + Etherscan link.
4. Assistant: “Whenever I receive 100 USDC, send 20 USDC to @alice and keep the rest.” → structured instruction → Approve & activate.
5. From a second wallet, pay the first one 100 USDC by handle.
6. Activity → the split row shows **Origin tx (Sepolia) → HandlePayReactive (Lasna) → Callback tx (Sepolia)**.

## License

MIT
