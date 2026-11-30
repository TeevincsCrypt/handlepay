# HandlePay — Your Setup Guide (Mainnet)

How to take HandlePay live with **real USDC** on **Base** (recommended) or **Ethereum mainnet**, with **Reactive Network mainnet** executing the automations.

You configure three places:
1. **Vercel → Settings → Environment Variables** (the website). After any change: **Deployments → ⋯ → Redeploy**.
2. **`contracts/.env` on your computer** (only for deploying contracts — never commit it).
3. A few accounts (Supabase, Groq, Telegram, Neynar).

> **Safety rules:** never put a private key in a variable that starts with `NEXT_PUBLIC_`; never paste keys into chat; use **dedicated** wallets for the deployer and attester (not your personal wallet).

> **Mainnet reality check:** the contracts are well-tested (68 tests) but **unaudited hackathon code**. Launch as a beta: keep the platform cap low (default 100 USDC per automation run), tell users to start small, and use the emergency pause if anything looks wrong (Part 8).

---

## ✅ Part 1 & 2 — Done
Accounts created; core Vercel variables set (`NEXT_PUBLIC_APP_URL`, `SESSION_SECRET`, Supabase, `GROQ_API_KEY`, `ATTESTER_PRIVATE_KEY`, `NEYNAR_API_KEY`), `supabase/schema.sql` run.

---

## Part 3 — Choose the network

| | **Base (recommended)** | Ethereum mainnet |
|---|---|---|
| Gas per payment | cents | several dollars |
| Farcaster fit | most Farcaster wallets live on Base | fine |
| `NETWORK` value | `base` | `ethereum` |
| Reactive callback proxy (built into deploy.sh) | `0xCc780DdE33f56f55dE778D42c930959374a4a068` | `0xFCE1F192F489c988392aBC16E91e359d540d94Fe` |

Both use **Reactive Network mainnet** (chain ID `1597`, RPC `https://mainnet-rpc.rnk.dev/`, explorer https://reactscan.net). These values are taken from dev.reactive.network and verified on-chain by `deploy.sh` before anything is spent.

HandlePay uses the current **Reactive Omni** model (official `reactive-lib-omni` library, system contract `0x8888…8888`) — nothing to install or change for this.

---

## Part 4 — Wallets and funds (real money)

| Wallet | Needs | Notes |
|---|---|---|
| **Deployer** (new, dedicated) | ~0.02 ETH on Base **+** ~3 REACT on Reactive mainnet | Deploys everything and owns it (pause, caps, linking). Keep it safe. |
| **Attester** | nothing | Its address = `VERIFIER_ADDRESS`. Key is already in Vercel. |
| **Demo payer** | ~2 USDC + a little ETH on Base | For the recorded proof (Part 6). |
| **Demo recipient** | a little ETH on Base | Owns the demo split rule. |

How to get them:
- **ETH on Base:** buy on an exchange and withdraw to Base, or bridge from Ethereum.
- **USDC on Base:** any exchange that supports USDC withdrawals to Base (native USDC, not USDbC).
- **REACT on Reactive mainnet:** buy **wrapped REACT on Base** — only the token at `0xeDAcC73AE9f73235934f72a43388404E4a2C4A24` is REACT (check this address before buying) — then use the **Swap** tab of the official Reactive **Token Portal** (linked from https://dev.reactive.network/token-portal) to move it *Base → Reactive Network*. The swap needs a little ETH on Base for the bridge fee.

Add Reactive mainnet to MetaMask: Network name `Reactive Mainnet`, RPC `https://mainnet-rpc.rnk.dev/`, chain ID `1597`, symbol `REACT`, explorer `https://reactscan.net`.

---

## Part 5 — Deploy the contracts (on your computer)

### 5.1 Tools (once)
- **Windows:** run `wsl --install` in PowerShell, open Ubuntu, and do everything inside it.
- Foundry: `curl -L https://foundry.paradigm.xyz | bash`, then `foundryup`
- Node.js 20+ and `jq` (`sudo apt install jq` / `brew install jq`)

### 5.2 Get the code
```bash
git clone https://github.com/TeevincsCrypt/handlepay.git
cd handlepay/contracts
npm install
cp .env.example .env
forge test
```
`forge test` should report **68 passed** (the first run downloads the Solidity 0.8.30 compiler).

### 5.3 Fill in `contracts/.env`

| Variable | Value |
|---|---|
| `NETWORK` | `base` |
| `DEPLOYER_PRIVATE_KEY` | deployer wallet key |
| `ORIGIN_RPC_URL` | `https://mainnet.base.org` works; a free **Alchemy/Infura/QuickNode** Base URL is more reliable |
| `USDC_ADDRESS` | Circle's **native USDC on Base** from https://developers.circle.com/stablecoins/usdc-contract-addresses |
| `VERIFIER_ADDRESS` | the attester wallet's **address** |
| `CRON_TOPIC` | keep default (Cron100 ≈ every 2 minutes) |
| `AUTOMATION_FUNDING` | `0.01ether` (Base ETH that pays for callbacks) |
| `REACTIVE_FUNDING` | `2ether` = 2 REACT (pays for reactive executions) |
| `PLATFORM_MAX_PER_EXECUTION` | `100000000` = 100 USDC max per automation run during beta (0 = off) |

`REACTIVE_RPC_URL` and `CALLBACK_PROXY` are filled automatically for your `NETWORK` — leave them commented out.

### 5.4 Deploy
```bash
./script/deploy.sh
```
In order, the script:
1. checks both chain IDs, that the callback proxy has code, and that the token is a 6-decimal `USDC`; shows your balances;
2. asks you to **type `mainnet`**;
3. deploys `HandleRegistry` and `HandlePayRouter` on Base;
4. deploys `HandlePayReactive` on Reactive mainnet (funded with REACT);
5. deploys `HandlePayAutomation` on Base, authorizing **only** that reactive contract (funded with ETH);
6. calls `setAutomation()` on Reactive to link them (starts rule mirroring and Cron);
7. sets the 100 USDC beta cap, writes `deployments/base.json` and prints these lines — add them all to Vercel:

```
NEXT_PUBLIC_NETWORK=base
NEXT_PUBLIC_USDC_ADDRESS=0x…
NEXT_PUBLIC_REGISTRY_ADDRESS=0x…
NEXT_PUBLIC_ROUTER_ADDRESS=0x…
NEXT_PUBLIC_AUTOMATION_ADDRESS=0x…
NEXT_PUBLIC_REACTIVE_ADDRESS=0x…
NEXT_PUBLIC_DEPLOY_BLOCK=…
```

Also add (recommended): `NEXT_PUBLIC_RPC_URL` = your Alchemy/Infura Base URL. If the Activity page errors later, add `LOG_CHUNK_BLOCKS=2000`.

➡️ **Redeploy.** The site now shows "Base · Reactive Network" and a beta notice. Check the reactive contract on https://reactscan.net — status should be **active**.

---

## Part 6 — Record the proof for the judges

Fill the demo section of `contracts/.env` (`DEMO_PAYER_PRIVATE_KEY`, `DEMO_RECIPIENT_PRIVATE_KEY`, and any three addresses for `DEMO_SPLIT_*`), then:
```bash
./script/demo-split.sh
```
It creates a real 70/20/10 rule, pays 1 USDC through HandlePay, waits for the Reactive callback and saves every hash to `deployments/demo-transactions-base.json`. Send me that file and `deployments/base.json` and I'll update `BUILD_STATUS.md`.

---

## Part 7 — Telegram bot and Farcaster

**Telegram** — add to Vercel: `TELEGRAM_BOT_TOKEN`, `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` (no `@`), `TELEGRAM_WEBHOOK_SECRET` (random letters/numbers). Redeploy, then open in a browser:
```
https://api.telegram.org/bot<TOKEN>/setWebhook?url=<YOUR_APP_URL>/api/telegram/webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>
```
Expect `"ok":true`. Optional: BotFather → `/setcommands` →
```
start - Start / link your account
link - Link this Telegram account to HandlePay
balance - Your USDC balance
pay - Prepare a payment: /pay @handle 5
automations - Your automations
help - How HandlePay works
```

**Farcaster** — nothing else to configure (`NEYNAR_API_KEY` is set). The wallet you connect must be a **verified address** on your Farcaster account.

---

## Part 8 — Running it safely on mainnet

Everyday owner actions have a helper (run in `contracts/`, it reads your `.env` and `deployments/<NETWORK>.json`):

```bash
./script/admin.sh status                 # links, cron, pause state, cap, balances, debt
./script/admin.sh cron-off               # stop Cron ticks (saves REACT when no schedules exist)
./script/admin.sh cron-on                # needed before using scheduled payments
./script/admin.sh pause                  # emergency stop (unpause to resume)
./script/admin.sh set-cap 100            # beta cap per automation run, in USDC
./script/admin.sh topup-callbacks 0.0002 # ETH credit for callbacks on Base
./script/admin.sh topup-reactive 1       # REACT credit on Reactive Network
```

The table below shows the equivalent raw commands.

| Situation | What to do (from the deployer wallet, e.g. with `cast`) |
|---|---|
| Something looks wrong | `cast send <ROUTER> "pause()"` and `cast send <AUTOMATION> "pause()"` — stops new payments, new rules and all automation runs. Users can still cancel their rules. `unpause()` to resume. |
| Change the beta cap | `cast send <AUTOMATION> "setPlatformMaxPerExecution(uint256)" 500000000` (= 500 USDC) |
| Callbacks stop running | A contract with *any* debt stops. Top up with `depositTo`: Base — `cast send 0xCc780DdE33f56f55dE778D42c930959374a4a068 "depositTo(address)" <AUTOMATION> --value 0.005ether`; Reactive — `cast send 0x8888888888888888888888888888888888888888 "depositTo(address)" <REACTIVE> --value 1ether`. Status shows on reactscan.net. |
| Save REACT when no schedules exist | `cast send <REACTIVE> "setCronSubscription(bool)" false` (Reactive RPC) — Cron ticks are billed even when nothing is due. `true` to turn back on. |
| Rotate the attester key | `cast send <REGISTRY> "setVerifier(address)" <NEW_ADDRESS>` and update `ATTESTER_PRIVATE_KEY` in Vercel |

Add `--rpc-url <RPC> --private-key <DEPLOYER_KEY>` to each command (Reactive commands use the Reactive RPC).

Also: write a short "Beta — use at your own risk, start small" note on your site/X, and consider a professional audit before promoting large amounts.

---

## Part 9 — End-to-end check, then submit

1. Wallet A: sign in → link Farcaster/Telegram → **Register on-chain**.
2. Wallet A → Assistant: *"Whenever I receive 5 USDC, send 1 USDC to @friend and keep the rest"* → **Approve & activate**.
3. Wallet B → Send → pay Wallet A's handle **5 USDC**.
4. Wallet A → Activity: "Split executed" with **Origin tx → Reactive → Callback tx**.

DoraHacks submission: GitHub URL, live URL, the four contract addresses (`deployments/base.json`), origin + callback tx hashes (`deployments/demo-transactions-base.json`), demo video (< 3 min).

---

## All variables

**Vercel**

| Variable | Status / source |
|---|---|
| `NEXT_PUBLIC_APP_URL`, `SESSION_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `ATTESTER_PRIVATE_KEY`, `NEYNAR_API_KEY` | ✅ done |
| `NEXT_PUBLIC_NETWORK` | `base` — from deploy.sh |
| `NEXT_PUBLIC_USDC_ADDRESS` | from deploy.sh |
| `NEXT_PUBLIC_REGISTRY_ADDRESS`, `NEXT_PUBLIC_ROUTER_ADDRESS`, `NEXT_PUBLIC_AUTOMATION_ADDRESS`, `NEXT_PUBLIC_REACTIVE_ADDRESS`, `NEXT_PUBLIC_DEPLOY_BLOCK` | from deploy.sh |
| `NEXT_PUBLIC_RPC_URL` | recommended (Alchemy/Infura Base URL) |
| `TELEGRAM_BOT_TOKEN`, `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` | Part 7 |
| `GROQ_MODEL`, `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`, `CRON_SECRET`, `LOG_CHUNK_BLOCKS` | optional |

**`contracts/.env`**: `NETWORK`, `DEPLOYER_PRIVATE_KEY`, `ORIGIN_RPC_URL`, `USDC_ADDRESS`, `VERIFIER_ADDRESS`, `CRON_TOPIC`, `AUTOMATION_FUNDING`, `REACTIVE_FUNDING`, `PLATFORM_MAX_PER_EXECUTION`, `DEMO_*` (optional overrides: `REACTIVE_RPC_URL`, `CALLBACK_PROXY`).

> Want a free rehearsal first? Set `NETWORK=sepolia` in `contracts/.env` (plus a Sepolia RPC and Sepolia USDC `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`; get lREACT by sending Sepolia ETH to the faucet `0x9b9BB25f1A81078C544C829c5EB7822d747Cf434`, 1 ETH → 100 lREACT, max 5 ETH) and `NEXT_PUBLIC_NETWORK=sepolia` in a Vercel *Preview* environment — same steps, testnet funds from faucets.
