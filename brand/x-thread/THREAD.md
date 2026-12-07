# HandlePay X thread (7 posts)

Attach `handlepay-thread-N.png` to post N. Each image is 2400×1350 (16:9). Before posting, check the handles `@0xReactive`, `@base` and `@DoraHacks`.

---

**1/7** (handlepay-thread-1.png)
```
Your social identity is your payment address. 🧵

Meet HandlePay: send USDC to anyone by their Farcaster or Telegram handle, and let AI + @0xReactive automate your payments on-chain.

Live on @base mainnet. Here's how it works 👇
```

**2/7** (handlepay-thread-2.png)
```
Step 1: Verify your handle.

Sign in with Farcaster, or link Telegram through the HandlePay bot. Your handle is then registered on-chain in the HandleRegistry on Base.

No verification, no payments. HandlePay never assumes a handle belongs to someone.
```

**3/7** (handlepay-thread-3.png)
```
Step 2: Describe automations in plain English.

"Whenever I receive 1 USDC, send 20% to my savings wallet."

The AI turns it into a structured rule and shows exactly what you'll sign. It can't move money. It only proposes.
```

**4/7** (handlepay-thread-4.png)
```
Step 3: Reactive Network executes it.

A friend pays my handle → PaymentSent fires on Base → my reactive contract on @0xReactive catches it → a callback on Base sends 20% to savings.

No bot. No keeper. Every step is a real mainnet tx.
```

**5/7** (handlepay-thread-5.png)
```
Step 4: Schedule recurring payments.

Allowances, subscriptions, rent, payroll. Set the amount, frequency and number of payments once.

Reactive Cron triggers each run, and the rule stops at its cap. In our demo: 2/2 runs executed ✅
```

**6/7** (handlepay-thread-6.png)
```
Safe by design:

• Funds stay in your wallet until a rule runs
• Per-run + lifetime caps on every rule
• Only authenticated Reactive callbacks can trigger it
• Pause or cancel anytime

It's in beta and unaudited, so start small.
```

**7/7** (handlepay-thread-7.png: end of thread)
```
That's HandlePay. Pay by handle. Automate with AI. Executed by Reactive Network.

Try it 👉 usehandlepay.vercel.app

Built for the Reactive Omni Buildathon on @DoraHacks.

If this was useful, like & repost the first post 💜
```
