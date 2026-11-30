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

## Architecture

```
          Ethereum Sepolia (origin + destination)                     Reactive Lasna
 ┌───────────────────────────────────────────────────────┐      ┌──────────────────────────┐
 │ HandleRegistry      verified handle → wallet          │      │ HandlePayReactive        │
 │                     (EIP-712 attestation + tx from    │      │  subscribes to:          │
 │                      the wallet itself)               │      │   • PaymentSent  ────────┼──┐
 │                                                       │      │   • RuleSync     ────────┼─┐│
 │ HandlePayRouter     pay(handle) ── emits PaymentSent ─┼─────▶│   • Cron (system)        │ ││
 │                                                       │      │  mirrors rules in ReVM,  │ ││
 │ HandlePayAutomation rules, caps, allowance-funded     │      │  evaluates triggers,     │ ││
 │   createSplitRule / createScheduledRule  ── RuleSync ─┼─────▶│  emits Callback(...)     │ ││
 │   executeSplit / executeScheduled  ◀── callback proxy ┼──────┤                          │ ││
 │   (authorizedSenderOnly + rvmIdOnly, dedupe, caps)    │      └──────────────────────────┘ ││
 └───────────────────────────────────────────────────────┘                                   ││
```

1. **Origin event** — someone pays you through `HandlePayRouter`; it records the payment and emits `PaymentSent(paymentId, from, to, token, amount, …)`.
2. **Reactive** — `HandlePayReactive` (Lasna) receives the log in its ReVM, looks up your mirrored split rules (kept in sync from `RuleSync` events) and emits `Callback(11155111, HandlePayAutomation, gas, executeSplit(rvmId, ruleId, paymentId))`.
3. **Callback** — Reactive’s callback proxy calls `HandlePayAutomation.executeSplit`. The contract checks the caller is the callback proxy and the ReVM ID is its own deployer, re-reads the payment from the router (so a callback can’t invent a payment), rejects duplicates, enforces per-execution / lifetime / daily caps and pulls the split from your wallet using the **capped allowance** you granted — atomically (no partial splits).
4. The destination emits `RuleSync` again, which flows back into the reactive mirror (a closed loop).

**Scheduled payments** use Reactive’s system **Cron** topic (default `Cron10`, `keccak256("Cron10(uint256)")`). On each tick the reactive contract emits `executeScheduled(rvmId, [due rule ids])` for rules its mirror considers due (with in-flight throttling and retry). The destination enforces `block.timestamp >= nextExecution`, advances the schedule, and never back-pays missed periods. No off-chain timer is involved.

### Security model

- Identities: a handle is never trusted because it exists. Farcaster = Sign In With Farcaster (custody / auth-address signature, verified against the IdRegistry) **and** the connected wallet must be one of the FID’s verified addresses (Neynar) or its custody address. Telegram = one-time, 10-minute, single-use deep-link code delivered to the bot by Telegram (webhook authenticated with `secret_token`). Only then does the backend sign an EIP-712 attestation, which `HandleRegistry.register` accepts **only when sent by the attested wallet**.
- Funds: non-custodial. Automations spend through an ERC-20 allowance equal to `requiredAllowance()` (sum of the remaining caps of your rules) — never unlimited.
- Callbacks: `authorizedSenderOnly` (callback proxy) + `rvmIdOnly` (ReVM ID = deployer), replay/duplicate protection per `(ruleId, paymentId)`, schedule due-ness on-chain, `nonReentrant`, `SafeERC20`.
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
- **Callback proxy:** from https://dev.reactive.network → Origins & Destinations; `deploy.sh` refuses an address with no code.
- **Reactive system contract:** `0x0000000000000000000000000000000000fffFfF`.
- **Mainnet guard rails:** owner-only emergency `pause()` on the router and automation contracts (users can still cancel their rules), and `setPlatformMaxPerExecution` (beta cap per automation run). `deploy.sh` requires typing `mainnet` before spending real funds.

## Running it

> **Owner checklist:** step-by-step setup (Vercel variables, Supabase, Groq, wallets, deploy, Telegram, Farcaster, submission) is in [`docs/SETUP_GUIDE.md`](./docs/SETUP_GUIDE.md).

### 1. Contracts

```bash
cd contracts
npm install                      # OpenZeppelin
forge test
cp .env.example .env             # set NETWORK, DEPLOYER_PRIVATE_KEY, VERIFIER_ADDRESS, USDC_ADDRESS, CALLBACK_PROXY, …
./script/deploy.sh               # deploys 3 contracts on the origin chain + 1 on Reactive, writes deployments/<NETWORK>.json
```

You need Sepolia ETH for the deployer, and lREACT on Lasna (obtained by sending Sepolia ETH to the Lasna faucet contract listed in the Reactive docs). The **same key** must deploy on both chains: it becomes the ReVM ID that callbacks are authenticated against.

`lib/forge-std` and `src/reactive-lib` are minimal API-compatible copies vendored because the bootstrap environment had no GitHub access; see the READMEs in those folders for swapping in upstream.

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
