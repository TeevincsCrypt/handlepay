// Registers the Telegram webhook + bot commands. Usage: node scripts/telegram-set-webhook.mjs
// Requires TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET and an https NEXT_PUBLIC_APP_URL in the environment.
const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const app = process.env.NEXT_PUBLIC_APP_URL;
if (!token || !secret || !app?.startsWith("https://")) {
  console.error("Set TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET and an https NEXT_PUBLIC_APP_URL");
  process.exit(1);
}
const call = async (method, body) => {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  console.log(method, j.ok ? "ok" : j.description);
};
await call("setWebhook", { url: `${app}/api/telegram/webhook`, secret_token: secret, allowed_updates: ["message"] });
await call("setMyCommands", {
  commands: [
    { command: "start", description: "Start / link your account" },
    { command: "link", description: "Link this Telegram account to HandlePay" },
    { command: "balance", description: "Your USDC balance" },
    { command: "pay", description: "Prepare a payment: /pay @handle 5" },
    { command: "automations", description: "Your automations" },
    { command: "help", description: "How HandlePay works" },
  ],
});
