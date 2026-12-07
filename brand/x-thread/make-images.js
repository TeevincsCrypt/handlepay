// Renders the 7 HandlePay thread images (1600x900 @1.5x) with Playwright.
const { chromium } = require("playwright");
const fs = require("fs");
const D = "/tmp/claude-0/thread";
const FONT = "/home/user/handlepay/web/node_modules/geist/dist/fonts/geist-sans";
const MONO = "/home/user/handlepay/web/node_modules/geist/dist/fonts/geist-mono";
const logo = fs.readFileSync(`${D}/img/logo.svg`, "utf8");
const img = (n) => `file://${D}/img/${n}.png`;

const css = `
@font-face{font-family:Geist;src:url(file://${FONT}/Geist-Regular.ttf);font-weight:400}
@font-face{font-family:Geist;src:url(file://${FONT}/Geist-Medium.ttf);font-weight:500}
@font-face{font-family:Geist;src:url(file://${FONT}/Geist-SemiBold.ttf);font-weight:600}
@font-face{font-family:Geist;src:url(file://${FONT}/Geist-Bold.ttf);font-weight:700}
@font-face{font-family:Mono;src:url(file://${MONO}/GeistMono-Medium.ttf);font-weight:500}
:root{--ink:#17134a;--muted:#6a6890;--accent:#5b4ff0;--line:#e3e1f4;--ok:#1f9d63}
*{box-sizing:border-box;margin:0}
body{width:1600px;height:900px;font-family:Geist;color:var(--ink);overflow:hidden;
 background:radial-gradient(900px 600px at 100% 0%,#dcd6ff 0%,rgba(220,214,255,0) 70%),
            radial-gradient(700px 500px at 0% 100%,#ece9ff 0%,rgba(236,233,255,0) 70%),linear-gradient(160deg,#fbfaff,#efecff)}
.top{position:absolute;left:72px;right:72px;top:56px;display:flex;align-items:center;justify-content:space-between}
.brand{display:flex;align-items:center;gap:14px;font-weight:700;font-size:30px;letter-spacing:-.5px}
.brand svg{height:46px;width:auto}
.count{font-weight:600;font-size:22px;padding:10px 20px;border-radius:999px;background:#fff;border:2px solid var(--line)}
.count b{color:var(--accent)}
.left{position:absolute;left:72px;top:170px;width:640px}
.kicker{display:inline-block;font-weight:700;font-size:20px;letter-spacing:1.5px;color:#fff;background:var(--accent);padding:9px 18px;border-radius:999px;margin-bottom:28px}
h1{font-size:68px;line-height:1.04;letter-spacing:-2.2px;font-weight:700}
h1 em{font-style:normal;color:var(--accent)}
p.sub{margin-top:26px;font-size:27px;line-height:1.42;color:var(--muted);font-weight:500}
ul{list-style:none;padding:0;margin-top:28px}
li{font-size:26px;font-weight:600;margin:14px 0;display:flex;gap:14px;align-items:center}
li i{width:34px;height:34px;border-radius:10px;background:#e8e5ff;color:var(--accent);display:grid;place-items:center;font-style:normal;font-size:20px;flex:none}
.foot{position:absolute;left:72px;bottom:52px;font-size:21px;font-weight:600;color:var(--muted)}
.foot b{color:var(--ink)}
.right{position:absolute;right:72px;top:150px;width:760px;height:680px;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:22px}
.shot{border-radius:22px;background:#fff;border:2px solid var(--line);box-shadow:0 30px 70px -20px rgba(40,30,130,.35);overflow:hidden}
.shot img{display:block;width:100%}
.chip{position:absolute;background:#fff;border:2px solid var(--line);border-radius:999px;padding:12px 22px;font-size:21px;font-weight:600;box-shadow:0 14px 30px -12px rgba(40,30,130,.35);display:flex;gap:10px;align-items:center}
.dot{width:12px;height:12px;border-radius:50%;background:var(--ok)}
.bubble{align-self:flex-end;background:var(--ink);color:#fff;font-size:24px;font-weight:500;padding:18px 26px;border-radius:26px 26px 6px 26px;max-width:640px;box-shadow:0 18px 40px -16px rgba(23,19,74,.5)}
.flow{display:flex;align-items:stretch;gap:14px;width:100%}
.step{flex:1;background:#fff;border:2px solid var(--line);border-radius:18px;padding:18px 18px}
.step small{display:block;font-size:15px;font-weight:700;letter-spacing:1.2px;color:var(--accent);margin-bottom:8px}
.step div{font-size:21px;font-weight:600;line-height:1.25}
.step span{display:block;font-family:Mono;font-size:14px;color:var(--muted);margin-top:8px}
.arrow{display:grid;place-items:center;font-size:28px;color:var(--accent);font-weight:700}
`;

const top = (n) => `<div class="top"><div class="brand">${logo}HandlePay</div><div class="count"><b>${n}</b> / 7</div></div>`;
const foot = `<div class="foot"><b>usehandlepay.vercel.app</b> &nbsp;·&nbsp; Live on Base mainnet &nbsp;·&nbsp; Executed by Reactive Network</div>`;

const slides = [
  // 1 — hook
  `${top(1)}<div class="left"><span class="kicker">INTRODUCING HANDLEPAY</span>
   <h1>Your social identity is your <em>payment address.</em></h1>
   <p class="sub">Send USDC to anyone by their Farcaster or Telegram handle. No copying 42-character wallet addresses.</p></div>
   <div class="right"><div class="shot" style="width:560px"><img src="${img("send")}"></div>
   <div class="chip" style="right:40px;top:40px"><span class="dot"></span>Verified handle → wallet</div></div>${foot}`,
  // 2 — verify
  `${top(2)}<div class="left"><span class="kicker">STEP 1 · VERIFY</span>
   <h1>Handles are <em>verified</em>, then recorded on-chain.</h1>
   <p class="sub">Sign In With Farcaster, or a one-time link from the HandlePay Telegram bot. A handle only receives money once it's registered in the HandleRegistry contract on Base.</p></div>
   <div class="right"><div class="shot" style="width:600px"><img src="${img("settings")}"></div>
   <div class="chip" style="right:0;top:60px"><span class="dot"></span>On-chain · HandleRegistry</div></div>${foot}`,
  // 3 — AI
  `${top(3)}<div class="left"><span class="kicker">STEP 2 · AUTOMATE WITH AI</span>
   <h1>Describe it. Review it. <em>Sign it.</em></h1>
   <p class="sub">Tell the assistant what you want in plain English. It turns that into a structured rule and shows exactly what you'll sign. The AI can't move money. It only proposes.</p></div>
   <div class="right" style="gap:26px"><div class="bubble">“Whenever I receive 1 USDC, send 20% to my savings wallet”</div>
   <div class="shot" style="width:600px"><img src="${img("preview")}"></div></div>${foot}`,
  // 4 — Reactive
  `${top(4)}<div class="left"><span class="kicker">STEP 3 · REACTIVE NETWORK</span>
   <h1>A friend pays your handle. <em>Reactive</em> splits it.</h1>
   <p class="sub">A reactive contract on Reactive Network watches for payments to you on Base, then calls back to pay out your rule automatically. No bot holds your keys.</p></div>
   <div class="right" style="gap:26px"><div class="flow">
     <div class="step"><small>1 · ORIGIN</small><div>PaymentSent on Base</div><span>1 USDC → @teevincs</span></div><div class="arrow">→</div>
     <div class="step"><small>2 · REACTIVE</small><div>HandlePayReactive reacts</div><span>Reactive mainnet</span></div><div class="arrow">→</div>
     <div class="step"><small>3 · CALLBACK</small><div>Split paid on Base</div><span>0.20 USDC → savings</span></div></div>
   <div class="shot" style="width:760px"><img src="${img("activity")}"></div></div>${foot}`,
  // 5 — Cron
  `${top(5)}<div class="left"><span class="kicker">STEP 4 · SCHEDULE</span>
   <h1>Recurring payments on <em>Reactive Cron.</em></h1>
   <p class="sub">Weekly allowances, subscriptions, rent, payroll. Set the amount, frequency and number of payments once. Cron triggers each run, and the rule ends at its cap.</p></div>
   <div class="right"><div class="shot" style="width:620px"><img src="${img("sched")}"></div>
   <div class="chip" style="right:30px;bottom:92px"><span class="dot"></span>Run 1/2 ✓ &nbsp; Run 2/2 ✓</div></div>${foot}`,
  // 6 — safety
  `${top(6)}<div class="left"><span class="kicker">SAFE BY DESIGN</span>
   <h1>Your wallet. Your caps. <em>Your call.</em></h1>
   <ul><li><i>✓</i>Funds stay in your wallet until a rule runs</li><li><i>✓</i>Per-run and lifetime caps on every rule</li>
   <li><i>✓</i>Only authenticated Reactive callbacks can trigger it</li><li><i>✓</i>Pause or cancel anytime</li></ul></div>
   <div class="right"><div class="shot" style="width:720px"><img src="${img("home")}"></div>
   <div class="chip" style="left:30px;bottom:150px"><span class="dot"></span>3 runs via Reactive · 0 failed</div></div>${foot}`,
];

// 7 — end of thread
const end = `${top(7)}
<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">
  <div style="font-weight:700;font-size:22px;letter-spacing:2px;color:var(--accent);background:#fff;border:2px solid var(--line);padding:12px 26px;border-radius:999px;margin-bottom:34px">🧵 END OF THREAD · 7 / 7</div>
  <h1 style="font-size:92px;letter-spacing:-3px">That's a wrap.</h1>
  <p class="sub" style="margin-top:22px;font-size:32px;max-width:1050px">Pay by handle. Automate with AI. Executed by Reactive Network.</p>
  <div style="margin-top:46px;display:flex;gap:18px;align-items:center">
    <div style="background:var(--accent);color:#fff;font-weight:700;font-size:34px;padding:22px 40px;border-radius:999px;box-shadow:0 20px 40px -14px rgba(91,79,240,.6)">Try it → usehandlepay.vercel.app</div>
  </div>
  <p style="margin-top:40px;font-size:24px;font-weight:600;color:var(--muted)">Thanks for reading! Like &amp; repost post 1 to share HandlePay 💜</p>
</div>
<div class="foot" style="left:0;right:0;text-align:center">Live on Base mainnet · Beta: contracts unaudited, use small amounts</div>`;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.5 });
  const all = [...slides, end];
  for (let i = 0; i < all.length; i++) {
    const f = `${D}/s${i + 1}.html`;
    fs.writeFileSync(f, `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${all[i]}</body></html>`);
    await p.goto(`file://${f}`);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(150);
    await p.screenshot({ path: `${D}/out/handlepay-thread-${i + 1}.png` });
  }
  await b.close();
  console.log("ok");
})();
