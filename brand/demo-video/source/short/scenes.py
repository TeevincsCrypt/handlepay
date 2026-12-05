# Short (<3 min) cut of the HandlePay demo. Same recordings and renderer as the full version.
V0, V1, V2 = "v0", "v1", "v2"

SCENES = [
    dict(id="title", card="title", lines=[
        "This is HandlePay, live on Base mainnet.",
        "Pay anyone by their social handle, and let Reactive Network run your payments automatically.",
    ]),
    dict(id="settings", chip="Step 1 · Verify your handles", segs=[(V0, 46, 61)], zoom=(290, 150, 940, 49), lines=[
        "Step one: I verified my Farcaster and Telegram handles.",
        "Both are registered on-chain in the HandleRegistry on Base. A handle only receives money once it's verified.",
    ]),
    dict(id="assistant", chip="Step 2 · Describe a rule in plain English", segs=[(V0, 66, 109)], zoom=(330, 270, 800, 72), lines=[
        "Step two: I tell the AI assistant: whenever I receive 1 USDC, send 20% to my savings wallet.",
        "The AI can't move money. It only proposes.",
    ]),
    dict(id="preview", chip="Step 2 · Review the exact rule", segs=[(V0, 110, 119)], zoom=(420, 200, 760, None), lines=[
        "The preview shows exactly what I'll sign: a split with a Reactive trigger, 20% to savings, with a per-run cap and a lifetime cap.",
    ]),
    dict(id="sign", chip="Step 2 · Approve & go live", segs=[(V0, 120, 155), (V0, 192, 199)], lines=[
        "I approve two transactions, and the rule is live. My funds stay in my wallet until it runs.",
    ]),
    dict(id="send", chip="Step 3 · A friend pays me by handle", segs=[(V0, 222, 259)], zoom=(360, 180, 800, 246), lines=[
        "Step three: a friend, on another wallet, pays me by typing my Farcaster handle, teevincs.",
        "HandlePay resolves it to my verified wallet. No address needed.",
    ]),
    dict(id="paid", chip="Step 3 · Confirmed on Base", segs=[(V0, 259, 291)], zoom=(380, 150, 820, 285), lines=[
        "They send 1 USDC through the HandlePay Router. Confirmed on Base.",
    ]),
    dict(id="split1", chip="Step 4 · Reactive Network takes over", segs=[(V1, 32, 45)], lines=[
        "Step four: Reactive Network takes over. Back on my wallet, Activity shows Split executed, without me doing anything.",
    ]),
    dict(id="split2", chip="Step 4 · Origin → Reactive → Callback", segs=[(V1, 96, 106)], zoom=(370, 266, 820, None), lines=[
        "One: the origin, the PaymentSent event on Base.",
        "Two: my reactive contract on Reactive Network catches it.",
        "Three: the callback on Base sends 0.20 USDC, my 20%, to savings. Each stage is a real transaction.",
    ]),
    dict(id="reactscan", chip="Proof on Reactscan", segs=[(V1, 86, 95)], delogo_wide=True, lines=[
        "Here's the reactive contract on Reactscan, with its executions and callbacks.",
    ]),
    dict(id="sched", chip="Step 5 · Schedule a payment", segs=[(V2, 2, 35)], zoom=(330, 270, 800, 5), lines=[
        "Step five: scheduled payments. I ask: send 0.2 USDC to my savings wallet every 2 minutes, 2 times.",
    ]),
    dict(id="schedprev", chip="Step 5 · Capped by design", segs=[(V2, 68, 74)], zoom=(430, 210, 780, None), lines=[
        "It runs on Reactive Cron, capped at 0.4 USDC in total. I approve it.",
    ]),
    dict(id="schedruns", chip="Step 5 · Reactive Cron executes", segs=[(V2, 124, 132), (V2, 264, 283)], zoom=(290, 170, 940, None), lines=[
        "Cron ticks my reactive contract, and when a payment is due, it calls back to Base.",
        "Run one, then run two, and the rule ends at its limit.",
    ]),
    dict(id="schedact", chip="Step 5 · Same verifiable trail", segs=[(V2, 289.5, 295.5)], zoom=(300, 150, 900, None), lines=[
        "Every run has the same trail: a Cron tick, the reactive contract, and the callback.",
    ]),
    dict(id="home", chip="The result", segs=[(V2, 296, 297.9)], zoom=(290, 205, 940, None), lines=[
        "In total: three runs by Reactive Network, 0.60 USDC automated, zero failures.",
    ]),
    dict(id="outro", card="outro", lines=[
        "HandlePay. Pay by handle, automate with AI, executed by Reactive Network.",
        "Live now at usehandlepay.vercel.app.",
    ]),
]


def speech(text: str) -> str:
    """Spoken form of a caption line (pronunciation fixes only)."""
    rep = [
        ("usehandlepay.vercel.app", "use handle pay dot vercel dot app"),
        ("0.20 USDC", "0.2 USDC"), ("0.40 USDC", "0.4 USDC"), ("0.60 USDC", "0.6 USDC"),
        ("USDC", "U S D C"), ("Reactscan", "React scan"), ("BaseScan", "Base Scan"),
        ("20%", "20 percent"), ("80%", "80 percent"),
        ("PaymentSent", "Payment Sent"), ("HandleRegistry", "Handle Registry"),
        ("teevincs", "tee vinks"), ("AI", "A.I."),
    ]
    for a, b in rep:
        text = text.replace(a, b)
    return text
