# Demo video spec. Each scene: chip label, source clips, optional zoom, narration sentences.
# zoom = (x, y, w, start_src_time) in source 1280x720 pixels; start is a source timestamp (None = from start).
V0, V1, V2 = "v0", "v1", "v2"

SCENES = [
    dict(id="title", card="title", lines=[
        "This is HandlePay, running live on Base mainnet.",
        "Your social handle becomes your payment address, and Reactive Network runs your payments automatically.",
        "Let's walk through it step by step.",
    ]),
    dict(id="landing", chip="The idea", segs=[(V0, 0, 40)], lines=[
        "Here's the HandlePay website.",
        "Instead of copying wallet addresses, you pay people by their Farcaster or Telegram handle, in USDC.",
        "You describe recurring payments to an AI assistant in plain English.",
        "And a reactive contract on Reactive Network watches HandlePay on Base, and executes those payments for you.",
    ]),
    dict(id="settings", chip="Step 1 · Verify your handles", segs=[(V0, 46, 61)], zoom=(290, 150, 940, 49), lines=[
        "Step one: identity.",
        "In Settings, I verified Farcaster with Sign In With Farcaster, and Telegram through the HandlePay bot.",
        "Both say On-chain: they're registered in the HandleRegistry contract on Base, pointing to my wallet.",
        "A handle only receives money after it's verified.",
        "On the right, I saved a wallet labeled savings.",
    ]),
    dict(id="assistant", chip="Step 2 · Describe a rule in plain English", segs=[(V0, 66, 109)], zoom=(330, 270, 800, 72), lines=[
        "Step two: create an automation. I have none yet, so I open the Assistant.",
        "I type: whenever I receive 1 USDC, send 20% to my savings wallet.",
        "The AI turns this into a structured instruction. It can't move money. It only proposes an action for me to review.",
    ]),
    dict(id="preview", chip="Step 2 · Review the exact rule", segs=[(V0, 110, 119)], zoom=(420, 200, 760, None), lines=[
        "Here's exactly what I'm about to sign.",
        "An automatic split with a Reactive trigger: on every payment I receive of at least 1 USDC, 20% goes to savings, and I keep 80%.",
        "Below are the caps: a maximum per run, and a lifetime cap. The contract can never spend more.",
    ]),
    dict(id="sign", chip="Step 2 · Approve in your wallet", segs=[(V0, 120, 155), (V0, 162, 169)], lines=[
        "I click Approve and activate, and confirm two transactions.",
        "One creates the rule on-chain. The other sets a capped USDC allowance.",
        "My money stays in my wallet until the rule runs. Each step links to the real transaction on BaseScan.",
    ]),
    dict(id="active", chip="Step 2 · The rule is live", segs=[(V0, 192, 199)], zoom=(290, 200, 940, None), lines=[
        "Back in Automations, my rule, 20% to savings, is now active.",
        "Reactive Network now watches for payments to me, even with the app closed.",
    ]),
    dict(id="switch", chip="Step 3 · A friend pays me by handle", segs=[(V0, 200, 221)], lines=[
        "Step three: someone pays me using only my handle.",
        "To play the friend, I switch to another wallet, HandlePay1.",
    ]),
    dict(id="send", chip="Step 3 · Pay by handle", segs=[(V0, 222, 259)], zoom=(360, 180, 800, 246), lines=[
        "On the Send page, the friend picks Farcaster and types my handle: teevincs.",
        "HandlePay resolves it from the on-chain registry: a verified identity, and the wallet it points to.",
        "They enter 1 USDC, add a note, and review.",
    ]),
    dict(id="paid", chip="Step 3 · Confirmed on Base", segs=[(V0, 259, 291)], zoom=(380, 150, 820, 285), lines=[
        "They approve an allowance for exactly 1 USDC, then the payment itself goes through the HandlePay Router.",
        "Confirmed on Base. My friend never needed my wallet address.",
    ]),
    dict(id="split1", chip="Step 4 · Reactive Network takes over", segs=[(V1, 32, 45)], lines=[
        "Step four is where Reactive Network takes over.",
        "Back on my own wallet, in Activity, a new entry appeared without me doing anything: Split executed.",
    ]),
    dict(id="split2", chip="Step 4 · Origin → Reactive → Callback", segs=[(V1, 96, 106)], zoom=(370, 266, 820, None), lines=[
        "Look at the three stages.",
        "One: the origin, the PaymentSent event from my friend's payment on Base.",
        "Two: Reactive Network. My reactive contract caught that event.",
        "Three: the callback. Reactive Network called my automation contract on Base, which sent 0.20 USDC, my 20%, to savings.",
        "Each stage links to a real transaction.",
    ]),
    dict(id="runs1", chip="Step 4 · Rule ran once", segs=[(V1, 46, 55)], zoom=(300, 205, 940, None), lines=[
        "The rule now shows one run, and 0.20 USDC executed.",
    ]),
    dict(id="reactscan", chip="Proof on Reactscan", segs=[(V1, 86, 95)], delogo_wide=True, lines=[
        "Here's my reactive contract on Reactscan, the Reactive Network explorer.",
        "Its subscriptions, reactive executions, and the callback it sent. Real cross-chain automation, not a simulation.",
    ]),
    dict(id="sched", chip="Step 5 · Schedule a payment", segs=[(V2, 2, 35)], zoom=(330, 270, 800, 5), lines=[
        "Step five: scheduled payments.",
        "I ask the Assistant: send 0.2 USDC to my savings wallet every 2 minutes, 2 times.",
        "Two minutes keeps the demo short. Normally, it's weekly or monthly.",
    ]),
    dict(id="schedsign", chip="Step 5 · Approve the schedule", segs=[(V2, 36, 67)], lines=[
        "It previews a scheduled payment, powered by Reactive Cron.",
        "I approve: one transaction creates the schedule, one updates my capped allowance.",
    ]),
    dict(id="schedprev", chip="Step 5 · Capped by design", segs=[(V2, 68, 74)], zoom=(430, 210, 780, None), lines=[
        "0.2 USDC to savings, every 2 minutes, up to 2 payments, capped at 0.4 USDC in total.",
    ]),
    dict(id="schedlist", chip="Step 5 · Waiting for the first run", segs=[(V2, 74, 92), (V2, 112, 121)], lines=[
        "In Automations, the scheduled rule shows 0 of 2 runs, and when the next payment is due.",
        "Its detail page shows caps, frequency, and history.",
    ]),
    dict(id="schedruns", chip="Step 5 · Reactive Cron executes", segs=[(V2, 124, 132), (V2, 264, 283)], zoom=(290, 170, 940, None), lines=[
        "Now we wait. Reactive Network's Cron ticks my reactive contract on a schedule.",
        "When a payment is due, it calls back to Base, and the payment executes.",
        "First run: 1 of 2. Two minutes later: 2 of 2, 0.40 USDC paid, and the rule ends at its limit.",
    ]),
    dict(id="schedact", chip="Step 5 · Same verifiable trail", segs=[(V2, 289.5, 295.5)], zoom=(300, 150, 900, None), lines=[
        "In Activity, each scheduled payment has the same trail: a Cron tick, my reactive contract, and the callback on Base.",
    ]),
    dict(id="home", chip="The result", segs=[(V2, 296, 297.9)], zoom=(290, 205, 940, None), lines=[
        "Home sums it up: three runs by Reactive Network, 0.60 USDC automated, zero failures.",
        "And my split is still active, ready for the next payment.",
    ]),
    dict(id="outro", card="outro", lines=[
        "That's HandlePay.",
        "Pay anyone by their verified handle. Describe automations in plain English. Let Reactive Network execute them, within caps you control.",
        "Live on Base mainnet, at usehandlepay.vercel.app. Thanks for watching.",
    ]),
]


def speech(text: str) -> str:
    """Spoken form of a caption line (pronunciation fixes only)."""
    rep = [
        ("usehandlepay.vercel.app", "use handle pay dot vercel dot app"),
        ("0.20 USDC", "0.2 USDC"), ("0.40 USDC", "0.4 USDC"), ("0.60 USDC", "0.6 USDC"),
        ("USDC", "U S D C"), ("Reactscan", "React scan"), ("BaseScan", "Base Scan"),
        ("HandlePay1", "HandlePay one"), ("20%", "20 percent"), ("80%", "80 percent"),
        ("PaymentSent", "Payment Sent"), ("HandleRegistry", "Handle Registry"),
        ("teevincs", "tee vinks"), ("AI", "A.I."), ("1 of 2", "one of two"), ("2 of 2", "two of two"), ("0 of 2", "zero of two"),
    ]
    for a, b in rep:
        text = text.replace(a, b)
    return text
