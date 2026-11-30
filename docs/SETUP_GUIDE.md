# HandlePay — Your Setup Guide (Mainnet)

How to take HandlePay live with **real USDC** on **Base** (recommended) or **Ethereum mainnet**, with **Reactive Network mainnet** executing the automations.

You configure three places:
1. **Vercel → Settings → Environment Variables** (the website). After any change: **Deployments → ⋯ → Redeploy**.
2. **`contracts/.env` on your computer** (only for deploying contracts — never commit it).
3. A few accounts (Supabase, Groq, Telegram, Neynar).

> **Safety rules:** never put a private key in a variable that starts with `NEXT_PUBLIC_`; never paste keys into chat; use **dedicated** wallets for the deployer and attester (not your personal wallet).

> **Mainnet reality check:** the contracts are well-tested (64 tests) but **unaudited hackathon code**. Launch as a beta: keep the platform cap low (default 100 USDC per automation run), tell users to start small, and use the emergency pause if anything looks wrong (Part 8).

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
| Explorer | basescan.org | etherscan.io |

Both use **Reactive Network mainnet** (chain ID `1597`).

Before deploying, confirm on **https://dev.reactive.network** → *Origins & Destinations* that your chain is supported on Reactive **mainnet** as both origin and destination, and copy its **Callback Proxy** address.

---

## Part 4 — Wallets and funds (real money)

| Wallet | Needs | Notes |
|---|---|---|
| **Deployer** (new, dedicated) | ~0.02 ETH on Base (or ~0.1 ETH on Ethereum) **+** ~2 REACT on Reactive mainnet | Deploys everything; becomes the contracts' owner (can pause). Keep it safe. |
| **Attester** | nothing | Its address = `VERIFIER_ADDRESS`. Key is already in Vercel. |
| **Demo payer** | ~2 USDC + a little ETH on your chain | For the recorded proof (Part 6). |
| **Demo recipient** | a little ETH on your chain | Owns the demo split rule. |

How to get them:
- **ETH on Base:** buy on an exchange and withdraw to Base, or bridge from Ethereum (e.g. the official Base bridge / Superbridge).
- **REACT on Reactive mainnet:** check https://reactive.network for where REACT trades and how to bridge it to the Reactive chain. (No faucet on mainnet.)
- **USDC on Base:** any exchange that supports withdrawals to Base.

Add Reactive mainnet to MetaMask (confirm values on dev.reactive.network): RPC `https://mainnet-rpc.rnk.dev/`, chain ID `1597`, symbol `REACT`, explorer `https://reactscan.net`.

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
```

### 5.3 Use the official Reactive library (recommended for mainnet)
```bash
forge install Reactive-Network/reactive-lib --no-git
```
Then in `contracts/foundry.toml` change the line `"reactive-lib/=src/reactive-lib/"` to `"reactive-lib/=lib/reactive-lib/src/"`, and run `forge test`. If anything fails to compile, send me the error — the vendored copy in `src/reactive-lib` mirrors the same API.

### 5.4 Fill in `contracts/.env`

| Variable | Value |
|---|---|
| `NETWORK` | `base` (or `ethereum`) |
| `DEPLOYER_PRIVATE_KEY` | deployer wallet key |
| `ORIGIN_RPC_URL` | Base: `https://mainnet.base.org` works; a free **Alchemy/Infura/QuickNode** Base URL is more reliable |
| `REACTIVE_RPC_URL` | `https://mainnet-rpc.rnk.dev/` (confirm in the Reactive docs) |
| `USDC_ADDRESS` | Circle's **native USDC** for your chain from https://developers.circle.com/stablecoins/usdc-contract-addresses — **not** USDbC/bridged USDC |
| `CALLBACK_PROXY` | from the Reactive docs (Part 3) |
| `VERIFIER_ADDRESS` | the attester wallet's **address** |
| `CRON_TOPIC` | keep default |
| `AUTOMATION_FUNDING` | `0.01ether` on Base (pays for callbacks; top up later by sending ETH to the Automation contract) |
| `REACTIVE_FUNDING` | `1ether` = 1 REACT (pays for reactive executions; top up later by sending REACT to the reactive contract) |
| `PLATFORM_MAX_PER_EXECUTION` | `100000000` = 100 USDC max per automation run during beta (0 = off) |

### 5.5 Test and deploy
```bash
forge test
```
```bash
./script/deploy.sh
```
The script checks chain IDs, that the callback proxy exists, that the token is a 6-decimal `USDC`, shows balances, warns if the vendored library is still in use, and asks you to **type `mainnet`** before spending real funds. It writes `deployments/base.json` and prints these lines — add them all to Vercel:

```
NEXT_PUBLIC_NETWORK=base
NEXT_PUBLIC_USDC_ADDRESS=0x…
NEXT_PUBLIC_REGISTRY_ADDRESS=0x…
NEXT_PUBLIC_ROUTER_ADDRESS=0x…
NEXT_PUBLIC_AUTOMATION_ADDRESS=0x…
NEXT_PUBLIC_REACTIVE_ADDRESS=0x…
NEXT_PUBLIC_DEPLOY_BLOCK=…
```

Also add (recommended on mainnet): `NEXT_PUBLIC_RPC_URL` = your Alchemy/Infura Base URL. If the Activity page errors later, add `LOG_CHUNK_BLOCKS=2000` (some providers limit log ranges).

➡️ **Redeploy.** The site now shows "Base · Reactive Network" and a beta notice.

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

| Situation | What to do (from the deployer wallet, e.g. with `cast`) |
|---|---|
| Something looks wrong | `cast send <ROUTER> "pause()"` and `cast send <AUTOMATION> "pause()"` — stops new payments, new rules and all automation runs. Users can still cancel their rules. `unpause()` to resume. |
| Change the beta cap | `cast send <AUTOMATION> "setPlatformMaxPerExecution(uint256)" 500000000` (= 500 USDC) |
| Callbacks stop running | Top up: send ETH to the **Automation** contract (origin chain) and REACT to the **Reactive** contract. Check the reactive contract on reactscan.net. |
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

**`contracts/.env`**: `NETWORK`, `DEPLOYER_PRIVATE_KEY`, `ORIGIN_RPC_URL`, `REACTIVE_RPC_URL`, `USDC_ADDRESS`, `CALLBACK_PROXY`, `VERIFIER_ADDRESS`, `CRON_TOPIC`, `AUTOMATION_FUNDING`, `REACTIVE_FUNDING`, `PLATFORM_MAX_PER_EXECUTION`, `DEMO_*`.

> Want a free rehearsal first? Set `NETWORK=sepolia` in `contracts/.env` (plus Sepolia RPC, Lasna RPC `https://lasna-rpc.rnk.dev/`, Sepolia USDC `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`) and `NEXT_PUBLIC_NETWORK=sepolia` in a Vercel *Preview* environment — same steps, testnet funds from faucets.
