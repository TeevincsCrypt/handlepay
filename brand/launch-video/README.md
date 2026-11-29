# HandlePay launch video

`handlepay-launch.mp4` — light theme (lavender/white, navy type), 30.5 s, 1920×1080, 30 fps, H.264 + AAC, original synthesized soundtrack (no licensed music).

| Time | Scene |
|---|---|
| 0.0–2.8 | "Messages • *became instant.*" |
| 2.8–5.0 | "*Payments* didn't." — lavender glow rises |
| 5.0–7.4 | A wallet address scrambles in: "Copy. Paste. *Pray.*" — struck through |
| 7.4–9.4 | "So we *rebuilt* it." |
| 9.4–11.2 | Brush-H logo reveal → flash to white |
| 11.2–13.4 | UI card: farcaster:@alice ✓ → "Pay 25.00 USDC" |
| 13.4–16.4 | Grid: **Pay → Split → *Schedule*** with Farcaster, Telegram, USDC, split bar |
| 16.4–19.6 | "Tell AI & *forget it.*" + typed instruction + structured rule chips |
| 19.6–22.8 | "Get paid by *handle*. Split it *automatically*." — payment cards fall in |
| 22.8–25.6 | Floating objects; letters assemble "beyond addresses" |
| 25.6–28.4 | H + HandlePay wordmark, tagline |
| 28.4–30.5 | "*Now live.*" · Farcaster · Telegram · USDC · Powered by Reactive Network |

Fonts: Geist + Instrument Serif Italic (OFL). `source/` has the frame-by-frame HTML timeline (`film.template.html`, placeholders filled with the logo paths), the soundtrack synthesizer (`music.py`) and the renderer (`render.cjs`, Playwright → ffmpeg). Font URLs in the HTML are absolute paths from the build machine — adjust before re-rendering.
