## HandlePay: your social identity is your payment address

**Live app:** https://usehandlepay.vercel.app · **Network:** Base mainnet + Reactive Network mainnet · **Code:** https://github.com/TeevincsCrypt/handlepay

### The problem
Crypto payments still depend on 42-character wallet addresses. People copy them by hand, paste them into chats, and sometimes send funds to the wrong one. Your Farcaster or Telegram handle is how people already know you, but nothing connects it safely to a wallet.

Recurring money tasks are also manual. Putting 20% of every payment into savings, or paying someone every week, means remembering to do it yourself. Automating it on-chain usually means trusting a centralized bot or keeper with your keys.

### How it works
1. **Verify a handle.** Users prove they own their Farcaster account (Sign In With Farcaster, checked against the account's verified addresses) or their Telegram account (a one-time link from the HandlePay bot). The server signs an EIP-712 attestation, and the user registers it in the **HandleRegistry** contract on Base. A handle resolves to a wallet only after this step. HandlePay never assumes a handle belongs to someone just because it exists.
2. **Pay by handle.** The sender types `farcaster:@name` or `telegram:@name`. HandlePay resolves it on-chain, shows the verified identity and wallet, and sends USDC through **HandlePayRouter**. The router emits a `PaymentSent` event.
3. **Describe an automation in plain English.** The AI assistant, an LLM running on Groq, turns "whenever I receive 1 USDC, send 20% to my savings wallet" into a structured, schema-validated rule. Deterministic code then checks it and shows a preview of exactly what will be signed. The AI cannot move funds. It only proposes, and the user signs every action.
4. **Reactive Network executes it.** Our reactive contract, **HandlePayReactive**, subscribes to `PaymentSent` and `RuleSync` events on Base and to Reactive Cron.
   - **Event-triggered splits:** an incoming payment that matches a rule makes the reactive contract request a callback to **HandlePayAutomation** on Base, which pays out the split.
   - **Scheduled payments:** Cron ticks check which payments are due and trigger callbacks for them.
   - **Authentication:** callbacks are accepted only from the Reactive callback proxy, and only when they come from our reactive contract.

```
Payer ──pay by handle──▶ HandlePayRouter (Base) ──PaymentSent──▶ HandlePayReactive (Reactive Network)
                                                                        │ react() → requestCallback
Savings / recipients ◀──USDC── HandlePayAutomation (Base) ◀──authenticated callback──┘
```

### Key features
- **Pay anyone by handle.** Users pay verified Farcaster and Telegram handles in USDC, with no wallet address needed.
- **AI payment assistant.** Users describe payments, splits and schedules in plain English and see a structured preview before signing.
- **Automatic splits.** Every incoming payment can be split to up to 5 recipients by percentage or fixed amount. Recipients can be handles, addresses or saved labels like "savings".
- **Scheduled and recurring payments.** These are powered by Reactive Cron: every N minutes, hours, days or weeks, for N payments.
- **Safety by design.**
  - Per-run and lifetime caps on every rule, plus an optional daily spending limit.
  - Funds stay in the user's wallet until a rule runs, behind a capped USDC allowance.
  - Users can pause or cancel any rule at any time. Owners can pause the whole platform in an emergency, and a platform beta cap applies per run.
- **Verifiable activity feed.** Built only from on-chain events. Every automation run shows its full trail: **origin event → Reactive Network → callback executed**, each linked to an explorer.
- **Telegram bot** for linking accounts and getting payment notifications.

### Tech stack
- **Smart contracts:** Solidity 0.8.30 with Foundry (68 tests passing) and OpenZeppelin.
  - Reactive Network contracts use `reactive-lib` (Omni): `AbstractReactive`, `AbstractCallback`, `SYSTEM.subscribe` and `requestCallbackV_1_0`, plus Reactive Cron.
  - The contracts are `HandleRegistry`, `HandlePayRouter`, `HandlePayAutomation` (callback contract, Base) and `HandlePayReactive` (Reactive Network).
- **Frontend:** Next.js 15, React 19, TypeScript, Tailwind CSS 4, wagmi and viem.
- **Auth and identity:**
  - Sign-In with Ethereum for wallet sessions.
  - Sign In With Farcaster through `@farcaster/auth-client`, plus the Farcaster IdRegistry.
  - Telegram Bot API.
  - EIP-712 attestations.
- **AI:** Groq (`openai/gpt-oss-120b`) with JSON-schema output, Zod validation and deterministic plan checks.
- **Backend and data:** Next.js API routes on Vercel, Supabase (Postgres) for linked accounts and settings, and an on-chain log indexer for activity.

### Deployed contracts (mainnet)
| Contract | Chain | Address |
|---|---|---|
| HandleRegistry | Base | [`0x97b008DdD9f7D6Cd61a1C45CcBBADbBb2c5f2B2F`](https://basescan.org/address/0x97b008DdD9f7D6Cd61a1C45CcBBADbBb2c5f2B2F) |
| HandlePayRouter | Base | [`0x4Dc8Cde96C0eb918d25De641310b4AB962553a90`](https://basescan.org/address/0x4Dc8Cde96C0eb918d25De641310b4AB962553a90) |
| HandlePayAutomation (callback) | Base | [`0x8cB3dDFF9e432D23e622Ff118A3fDDA192993Fb4`](https://basescan.org/address/0x8cB3dDFF9e432D23e622Ff118A3fDDA192993Fb4) |
| HandlePayReactive (reactive) | Reactive mainnet | [`0x0dD97a8C7Dc1F143f682BD5c306BF00efc9396B9`](https://reactscan.net/address/0x0dD97a8C7Dc1F143f682BD5c306BF00efc9396B9) |

### Reactive workflow: live transactions
| Step | Transaction |
|---|---|
| 1. Origin: `PaymentSent` on Base (1 USDC paid to `farcaster:@teevincs`) | [`0xa92930a18bc6ebc6419216699b6dc6f4419b83e2ec817b14ee77fbd251d93d2c`](https://basescan.org/tx/0xa92930a18bc6ebc6419216699b6dc6f4419b83e2ec817b14ee77fbd251d93d2c) |
| 2. Reactive Network: HandlePayReactive reacts | see [Reactscan](https://reactscan.net/address/0x0dD97a8C7Dc1F143f682BD5c306BF00efc9396B9) |
| 3. Callback: `executeSplit` on HandlePayAutomation (0.20 USDC → savings) | `0x18dd…4ff6` *(paste the full hash)* |
| Scheduled payment run 1 (Cron → callback) | `0xa1e1…f9ea` *(paste the full hash)* |
| Scheduled payment run 2 (Cron → callback) | `0xa05a…ecc2` *(paste the full hash)* |

### Why Reactive Network
HandlePay's automations have to react to on-chain events and to time **without** a centralized server or keeper holding user keys. Reactive Network gives us both triggers:
- **Event subscriptions:** `PaymentSent` triggers splits.
- **Cron:** time triggers scheduled payments.

It also gives us authenticated cross-chain callbacks into Base. Without it, we would need an off-chain bot watching the chain and signing transactions, which brings back exactly the trust and uptime risks HandlePay is designed to remove.

### Demo
- **Video:** *(add the YouTube link)*
- **Try it:** https://usehandlepay.vercel.app. Connect a wallet on Base, verify a handle in Settings, then ask the assistant to set up a split.

> Beta: the contracts are unaudited. Use small amounts. Every automation has caps and can be paused or cancelled at any time.
