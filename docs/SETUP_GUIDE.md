# HandlePay — Your Setup Guide

Everything you (the owner) need to do to take HandlePay from "site is live on Vercel" to "fully working demo with real Reactive transactions". Do the parts in order — each one unlocks the next.

**Where you add variables:** Vercel → your project → **Settings → Environment Variables** (tick Production, Preview and Development). After adding or changing variables, go to **Deployments → ⋯ → Redeploy**. Variables starting with `NEXT_PUBLIC_` are baked in at build time, so a redeploy is required for them.

**Check your progress any time:** open the app → **Settings** → the **Server integrations** card shows what's configured and what's missing.

> Never put a private key or secret in a variable whose name starts with `NEXT_PUBLIC_` — those are visible to every visitor.

---

## ✅ Part 0 — Done

- Repo on GitHub, Vercel project with **Root Directory = `web`**
- `NEXT_PUBLIC_APP_URL` = your Vercel URL (e.g. `https://handlepay.vercel.app`, no trailing slash)

---

## Part 1 — Core app (≈ 15 min, no crypto needed)

### 1.1 `SESSION_SECRET`
A random string, 32+ characters. Generate one:
```bash
openssl rand -hex 32
```
(or any password generator, 40+ characters).

### 1.2 Supabase database → `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
1. Create a free project at https://supabase.com.
2. Open **SQL Editor → New query**, paste the whole of [`supabase/schema.sql`](../supabase/schema.sql), click **Run**.
3. **Project Settings → API**: copy **Project URL** → `SUPABASE_URL`, and the **`service_role`** key (the secret one, not `anon`) → `SUPABASE_SERVICE_ROLE_KEY`.

Without these, wallet sign-in works locally but fails in production (the app refuses to store data on Vercel's read-only disk).

### 1.3 Groq (AI assistant) → `GROQ_API_KEY`
1. https://console.groq.com/keys → **Create API Key** → `GROQ_API_KEY`.
2. Optional: `GROQ_MODEL` — defaults to `openai/gpt-oss-120b`. If Groq retires it, set any current model from https://console.groq.com/docs/models (models with *Structured Outputs* support work best; others fall back to JSON mode automatically).

### 1.4 Identity attester key → `ATTESTER_PRIVATE_KEY`
A **brand-new, empty** wallet key used only to sign "this handle is verified" attestations. It never needs funds.
- With Foundry: `cast wallet new` → copy the private key (`0x…`).
- Or create a fresh account in MetaMask → Account details → Show private key.

Save two things:
- private key → Vercel `ATTESTER_PRIVATE_KEY`
- its **address** → you'll use it as `VERIFIER_ADDRESS` in Part 3.

➡️ **Redeploy.** Then on the site: connect a wallet (Sepolia) and press **Sign in** — it should work.

---

## Part 2 — Testnet funds

Create (or reuse) a **deployer wallet** — a separate wallet from the attester. The same deployer key must deploy on both chains.

| You need | Amount | How |
|---|---|---|
| Sepolia ETH (deployer) | ~0.3 ETH | Any Sepolia faucet, e.g. Google Cloud Web3 faucet, Alchemy, Infura, or a PoW faucet. |
| Lasna REACT (deployer) | ~2 REACT | Reactive's faucet: send Sepolia ETH to the **Reactive faucet contract on Sepolia** and receive testnet REACT on Lasna. Get the current faucet address and rate from https://dev.reactive.network (search "faucet"). |
| Sepolia USDC (for testing payments) | a few USDC per test wallet | https://faucet.circle.com → Ethereum Sepolia. |

Add Lasna to MetaMask to see your REACT: RPC `https://lasna-rpc.rnk.dev/`, chain ID `5318007`, symbol `REACT`, explorer `https://lasna.reactscan.net`.

---

## Part 3 — Deploy the contracts (≈ 10 min)

Run this **on your computer** (or ask me to do it in a cloud session started on the `handlepay` environment, which has network access to both chains).

### 3.1 Install tools (once)
- Foundry: https://book.getfoundry.sh/getting-started/installation (`curl -L https://foundry.paradigm.xyz | bash`, then `foundryup`)
- Node.js 20+ and `jq` (`brew install jq` / `apt install jq`)
- **Windows:** the deploy scripts are bash — install WSL (`wsl --install` in PowerShell, then open Ubuntu) and run everything inside it.
- The first `forge build`/`forge test` downloads the Solidity 0.8.28 compiler automatically.

### 3.2 Configure
```bash
git clone https://github.com/TeevincsCrypt/handlepay.git
cd handlepay/contracts
npm install
cp .env.example .env
```
Edit `contracts/.env`:

| Variable | Value |
|---|---|
| `DEPLOYER_PRIVATE_KEY` | deployer wallet key (funded in Part 2) |
| `SEPOLIA_RPC_URL` | keep the default, or an Alchemy/Infura Sepolia URL (more reliable) |
| `REACTIVE_RPC_URL` | `https://lasna-rpc.rnk.dev/` |
| `USDC_ADDRESS` | keep default (Circle Sepolia USDC) |
| `SEPOLIA_CALLBACK_PROXY` | **verify** on https://dev.reactive.network → "Origins & Destinations" → Ethereum Sepolia → *Callback Proxy*. Replace if different. |
| `VERIFIER_ADDRESS` | the attester **address** from Part 1.4 |
| `CRON_TOPIC` | keep default (Cron10 ≈ every 10 Reactive blocks) |

### 3.3 Test and deploy
```bash
forge test
```
```bash
./script/deploy.sh
```
The script checks chain IDs, that the callback proxy exists and that USDC has 6 decimals, then deploys 3 contracts on Sepolia and 1 on Lasna. It writes `deployments/sepolia-lasna.json` and prints five lines:

```
NEXT_PUBLIC_REGISTRY_ADDRESS=0x…
NEXT_PUBLIC_ROUTER_ADDRESS=0x…
NEXT_PUBLIC_AUTOMATION_ADDRESS=0x…
NEXT_PUBLIC_REACTIVE_ADDRESS=0x…
NEXT_PUBLIC_DEPLOY_BLOCK=…
```

➡️ Add all five to Vercel and **Redeploy**. The yellow "Contracts not configured" banner disappears.

### 3.4 Record the proof (needed for judging)
Fill the demo section of `contracts/.env`: two more funded test wallets (`DEMO_PAYER_PRIVATE_KEY` needs ≥1 USDC + gas, `DEMO_RECIPIENT_PRIVATE_KEY` needs gas) and any three addresses for `DEMO_SPLIT_*`. Then:
```bash
./script/demo-split.sh
```
It creates a real split rule, makes a real payment, waits for the Reactive callback and saves every transaction hash to `deployments/demo-transactions.json`. Commit both JSON files, or send them to me and I'll update `BUILD_STATUS.md`.

---

## Part 4 — Telegram bot (≈ 5 min)

1. In Telegram, message **@BotFather** → `/newbot` → choose a name and a username ending in `bot`.
2. Add to Vercel:
   - `TELEGRAM_BOT_TOKEN` = the token BotFather gives you
   - `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` = the username **without** `@`
   - `TELEGRAM_WEBHOOK_SECRET` = another random string (`openssl rand -hex 24`, letters/numbers only)
3. **Redeploy.**
4. Connect the bot to your site — open this URL in a browser (fill in the three values):
   ```
   https://api.telegram.org/bot<TOKEN>/setWebhook?url=<NEXT_PUBLIC_APP_URL>/api/telegram/webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>
   ```
   You should see `"ok":true`.
5. Optional: in BotFather `/setcommands` → paste:
   ```
   start - Start / link your account
   link - Link this Telegram account to HandlePay
   balance - Your USDC balance
   pay - Prepare a payment: /pay @handle 5
   automations - Your automations
   help - How HandlePay works
   ```
6. Test: on the site **Settings → Link Telegram** → press **Start** in the bot → back on the site, **Register on-chain**.

Your Telegram account needs a public **username** (Telegram Settings → Username) — that is the handle people pay.

---

## Part 5 — Farcaster (≈ 2 min)

- Recommended: free API key at https://dev.neynar.com → `NEYNAR_API_KEY`. It lets HandlePay read your profile picture and **verified addresses**.
- Without it, only the account's custody wallet can be linked.
- To link: the wallet you connect to HandlePay must be listed under **Verified addresses** in your Farcaster client (or be the custody wallet).
- Sign In With Farcaster is bound to the domain in `NEXT_PUBLIC_APP_URL` — keep it equal to the URL you actually open.

---

## Part 6 — Optional extras

| Variable | Why |
|---|---|
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | Mobile wallets via QR. Free at https://cloud.reown.com. |
| `NEXT_PUBLIC_SEPOLIA_RPC_URL` | A private Alchemy/Infura Sepolia URL makes the Activity page faster and more reliable than the public RPC. |
| `CRON_SECRET` | Protects the Telegram notification job. Vercel runs it daily; for near-real-time alerts, call `<APP_URL>/api/cron/telegram-notify` every 5 min from https://cron-job.org with header `Authorization: Bearer <CRON_SECRET>`. |

Don't set `NEXT_PUBLIC_USDC_ADDRESS` — the default is Circle's official Sepolia USDC.

---

## Full variable checklist (Vercel)

| Variable | Part | Required |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | 0 | ✅ done |
| `SESSION_SECRET` | 1 | ✅ |
| `SUPABASE_URL` | 1 | ✅ |
| `SUPABASE_SERVICE_ROLE_KEY` | 1 | ✅ |
| `GROQ_API_KEY` | 1 | ✅ for the assistant |
| `GROQ_MODEL` | 1 | optional |
| `ATTESTER_PRIVATE_KEY` | 1 | ✅ for registering handles |
| `NEXT_PUBLIC_REGISTRY_ADDRESS` | 3 | ✅ |
| `NEXT_PUBLIC_ROUTER_ADDRESS` | 3 | ✅ |
| `NEXT_PUBLIC_AUTOMATION_ADDRESS` | 3 | ✅ |
| `NEXT_PUBLIC_REACTIVE_ADDRESS` | 3 | ✅ |
| `NEXT_PUBLIC_DEPLOY_BLOCK` | 3 | ✅ |
| `TELEGRAM_BOT_TOKEN` | 4 | for Telegram |
| `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` | 4 | for Telegram |
| `TELEGRAM_WEBHOOK_SECRET` | 4 | for Telegram |
| `NEYNAR_API_KEY` | 5 | recommended |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | 6 | optional |
| `NEXT_PUBLIC_SEPOLIA_RPC_URL` | 6 | optional |
| `CRON_SECRET` | 6 | optional |

---

## Part 7 — Submission

1. Run the end-to-end test once in the browser:
   - Wallet A links Farcaster or Telegram.
   - In the Assistant, type: *"Whenever I receive 100 USDC, send 20 USDC to @friend and keep the rest"* → **Approve & activate**.
   - Wallet B sends Wallet A 100 USDC by handle.
   - Activity on Wallet A shows **Origin → Reactive → Callback** with both transaction links.
2. Copy the addresses and hashes into `BUILD_STATUS.md` (or send them to me).
3. Record the < 3 min demo (script in the README).
4. On DoraHacks, submit: the GitHub URL, the Vercel URL, the contract addresses, the origin and callback transaction hashes, and the video.
