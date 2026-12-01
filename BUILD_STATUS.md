# HandlePay — Build Status

_Last updated: 2026-11-29_

## Summary

| Area | Status |
|---|---|
| Smart contracts (4) | ✅ Written, 68/68 Foundry tests passing (incl. mainnet guard rails: emergency pause, platform cap) |
| Network support | ✅ `base` / `ethereum` mainnet + Reactive mainnet, or `sepolia` + Lasna — one setting (`NETWORK` / `NEXT_PUBLIC_NETWORK`) |
| Reactive integration (Reactive Omni: system-contract subscriptions, rule mirror, Cron, `requestCallbackV_1_0`) | ✅ Implemented on the official `reactive-lib-omni`, simulated end-to-end in tests · ✅ deployed on Reactive mainnet |
| Web app (all pages + API) | ✅ Builds (`next build`), exercised end-to-end against a local chain |
| UI redesign (lavender fintech system, new landing page) | ✅ Tokens in `web/src/app/globals.css`; landing rebuilt; all app pages re-themed and re-verified in the browser |
| AI assistant (Groq structured outputs + validation) | ✅ Implemented · ⏳ needs `GROQ_API_KEY` to run |
| Farcaster identity (SIWF + verified address check) | ✅ Implemented · ⏳ needs `NEYNAR_API_KEY` (optional) + live test |
| Telegram identity + bot | ✅ Implemented, linking verified via webhook in local E2E · ⏳ needs bot token + public URL |
| Web app hosting | ✅ Live on Vercel (Root Directory `web`) — env vars in progress, see `docs/SETUP_GUIDE.md` |
| Mainnet deployment | ✅ Deployed on Base + Reactive mainnet (addresses below) · ✅ live split + scheduled payments executed (hashes below) |

## Completed

**Contracts** (`contracts/src`)
- `HandleRegistry` — verified identity → wallet; EIP-712 attestations from the verifier, must be submitted by the attested wallet; nonce + deadline; Farcaster/Telegram namespaces separate; handle rename / takeover handling; unregister.
- `HandlePayRouter` — pay by handle (resolved on-chain) or wallet with identity pinning; stores every payment; emits `PaymentSent` (origin event).
- `HandlePayAutomation` — Reactive callback contract: split rules (bps or fixed legs, ≤ 5, ≤ 100%), scheduled rules (≥ 60 s interval), per-execution / lifetime / max-executions / daily caps, pause / resume / cancel / pauseAll, atomic execution with readable failure events, duplicate protection, callback-proxy + reactive-contract authentication (`onlyServiceProvider` + `onlyCallbackSender`), owner emergency pause and platform cap, `requiredAllowance()` for capped approvals, `RuleSync` mirror events.
- `HandlePayReactive` — subscribes to `PaymentSent`, `RuleSync` and a system Cron topic; maintains a rule mirror; requests `executeSplit` / `executeScheduled` callbacks with in-flight throttling and retry.
- Tests (68): registry (14), router (7), automation incl. all permission tests from the brief (29), safeguards (6), reactive (12) incl. full origin → `react()` (from the system contract) → `requestCallbackV_1_0` → callback-proxy delivery for splits and Cron schedules, rejection of callbacks from other reactive contracts, `onlySystem`, subscription management, pause propagation.
- `script/deploy.sh` (with preflight: chain ids, callback proxy has code, USDC decimals) and `script/demo-split.sh` (live Workflow A, records hashes to `deployments/demo-transactions.json`).

**Web** (`web/`)
- Landing, onboarding (wallet → Farcaster/Telegram → register on-chain), dashboard, send, assistant, automations (list / detail with execution history / manual builder), activity, settings (identities, saved wallets, daily limit, permissions + revoke, notifications, integration status).
- SIWE wallet sessions; Farcaster SIWF verification; Telegram one-time deep links; attestation signing; on-chain resolution; AI parse → validate → preview → sign; activity indexer from on-chain logs (no fabricated records); Telegram webhook bot; notification cron.
- Local end-to-end run (anvil, chain id 11155111, real contracts): SIWE, Telegram link via webhook (+ replay rejected), attestation misuse rejected, on-chain registration, pay by handle, split rule + capped allowance, callback execution, activity indexing (origin tx ↔ callback tx), scheduled execution; plus Playwright UI flows (sign-in, send payment, create split). In that local run a test EOA stood in for the Reactive callback proxy — **this is not a Reactive transaction and is not claimed as one.**

## Blocked / needs credentials

| Item | What is needed |
|---|---|
| Deploy to Sepolia + Lasna | `DEPLOYER_PRIVATE_KEY` with Sepolia ETH and Lasna lREACT; network access to `ethereum-sepolia-rpc.publicnode.com` and `lasna-rpc.rnk.dev`. The build session’s network policy blocked these hosts (and GitHub / dev.reactive.network). A `handlepay` cloud environment allowing them has been created; start a session on it to deploy. |
| Verify Reactive constants | Confirm `SEPOLIA_CALLBACK_PROXY`, Lasna faucet and supported-chain list on https://dev.reactive.network/ (docs were unreachable from the build sandbox). Cron topic hashes were verified by computing `keccak256("CronN(uint256)")`. |
| AI assistant | `GROQ_API_KEY` (optional `GROQ_MODEL`) |
| Farcaster | `NEYNAR_API_KEY` (recommended), public https `NEXT_PUBLIC_APP_URL` matching the SIWF domain |
| Telegram | `TELEGRAM_BOT_TOKEN`, `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, public https URL |
| Database (production) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, run `supabase/schema.sql` |
| Sessions / attestations | `SESSION_SECRET`, `ATTESTER_PRIVATE_KEY` |

## Contract deployment status — Base mainnet + Reactive mainnet (Reactive Omni)

Deployed 2026-12-01. Origin/destination: Base (8453). Reactive Network mainnet (1597). USDC: Circle native USDC on Base `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`. Callback proxy: `0xCc780DdE33f56f55dE778D42c930959374a4a068`. Deploy block (Base): 64516096. Platform cap: 100 USDC per automation run.

| Contract | Chain | Address | Deploy tx |
|---|---|---|---|
| HandleRegistry | Base | [`0x97b008DdD9f7D6Cd61a1C45CcBBADbBb2c5f2B2F`](https://basescan.org/address/0x97b008DdD9f7D6Cd61a1C45CcBBADbBb2c5f2B2F) | [`0x4f2312…186c8`](https://basescan.org/tx/0x4f231294fc24c1bc55b372ed3e20fbfff3423d5959e0978b5b11fc8b6fb186c8) |
| HandlePayRouter | Base | [`0x4Dc8Cde96C0eb918d25De641310b4AB962553a90`](https://basescan.org/address/0x4Dc8Cde96C0eb918d25De641310b4AB962553a90) | [`0x9f6501…3eee70`](https://basescan.org/tx/0x9f6501fb8d1b6b6d737515f2b22c48d100a2fdf8bee6d7c1fd614d567d3eee70) |
| HandlePayReactive | Reactive mainnet | [`0x0dD97a8C7Dc1F143f682BD5c306BF00efc9396B9`](https://reactscan.net/address/0x0dD97a8C7Dc1F143f682BD5c306BF00efc9396B9) | `0xa0d86b7d9f9235b83c626096b34028b1a12dbf48a4607d7450352dd0f8eca81c` |
| HandlePayAutomation | Base | [`0x8cB3dDFF9e432D23e622Ff118A3fDDA192993Fb4`](https://basescan.org/address/0x8cB3dDFF9e432D23e622Ff118A3fDDA192993Fb4) | [`0xbfe0f3…55b92f`](https://basescan.org/tx/0xbfe0f32da25f7320edd9859b41af03e39d80906ef56ce3f58672da935555b92f) |

Linking and admin transactions (Reactive mainnet):
- `HandlePayReactive.setAutomation(0x8cB3…3Fb4)`: `0x4a8a4bfd31e73724d2dd0119ebd7aec1eaec71f28a8cdf1eb96869c4e51153a8`
- `setCronSubscription(false)` (Cron off until scheduled payments are demoed): `0xbbdd155d77bd5c18a93c895af6d9716f2674a8d8665a58ebd861c4fa9902e8b4`

## Reactive transaction hashes (origin → callback)

First live split executed on Base + Reactive mainnet (2026-12-01).

- Origin (`PaymentSent`, 1 USDC to farcaster:@teevincs): [`0xa92930a18bc6ebc6419216699b6dc6f4419b83e2ec817b14ee77fbd251d93d2c`](https://basescan.org/tx/0xa92930a18bc6ebc6419216699b6dc6f4419b83e2ec817b14ee77fbd251d93d2c)
- Reactive execution: see [Reactscan](https://reactscan.net/address/0x0dD97a8C7Dc1F143f682BD5c306BF00efc9396B9) → Reactive Executions
- Callback (`executeSplit`, 0.20 USDC → savings): `0x18dd…4ff6` (full hash to be added)
- Scheduled payment callbacks (Reactive Cron): `0xa1e1…f9ea`, `0xa05a…ecc2` (full hashes to be added)

## Remaining tasks

1. Deploy (`deploy.sh`), set web env, run `demo-split.sh`, paste addresses + hashes here.
2. Run a scheduled payment through Lasna Cron on testnet and record its callback hash.
3. Live-test Farcaster SIWF and the Telegram bot on a public deployment (e.g. Vercel).
4. Record the < 3 min demo video.
5. Optional: swap vendored `forge-std` / `reactive-lib` copies for upstream via `forge install`.

## Known issues / limitations

- Split triggers are payments made **through HandlePayRouter** (pay-by-handle). Arbitrary USDC transfers to your wallet don’t trigger rules (that would need per-wallet dynamic subscriptions).
- “Monthly” schedules are fixed 30-day intervals (the contract uses fixed intervals). Payments run at the first Cron tick after they are due.
- The reactive rule mirror uses the Reactive block timestamp as a coarse filter; the destination contract is authoritative and the mirror re-syncs after every execution or skip.
- Activity indexing scans logs from `NEXT_PUBLIC_DEPLOY_BLOCK` on each request (10 s cache). Fine for a testnet demo; a production deployment would persist an index.
- Coinbase Wallet SDK analytics calls fail in restricted networks (harmless console noise).
