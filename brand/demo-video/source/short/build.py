"""Render the HandlePay demo video: framed screen recordings + zooms + chips, Kokoro voiceover, captions, music."""
import json, os, subprocess, sys, textwrap
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, os.path.dirname(__file__))
from scenes import SCENES

B = "/tmp/claude-0/demo/short"
SRC = {"v0": "/tmp/claude-0/demo/v0.mp4", "v1": "/tmp/claude-0/demo/v1.mp4", "v2": "/tmp/claude-0/demo/v2.mp4"}
W, H, FPS = 1920, 1080, 30
BOX_X, BOX_Y, BOX_W, BOX_H = 120, 102, 1680, 856  # video box; 1280x652 source content area scaled 1.3125
CROP_Y, CROP_H = 32, 652
LEAD, GAP, TAIL = 0.25, 0.26, 0.4
ONLY = set(sys.argv[1:])

INK, MUTED, ACCENT, CANVAS = (23, 19, 74), (106, 104, 144), (91, 79, 240), (246, 246, 252)
FD = os.path.expanduser("~/.fonts/")
def font(w, s): return ImageFont.truetype(FD + {"r": "Geist-Regular.ttf", "m": "Geist-Medium.ttf", "s": "Geist-SemiBold.ttf", "b": "Geist-Bold.ttf"}[w], s)

meta = json.load(open(f"{B}/vo/meta.json"))
os.makedirs(f"{B}/clips", exist_ok=True)

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        print(" ".join(cmd)[:3000]); print(r.stderr[-3000:]); raise SystemExit(1)

# ---------- backgrounds ----------
def gradient():
    y = np.linspace(0, 1, H)[:, None]; x = np.linspace(0, 1, W)[None, :]
    a = np.array([248, 247, 255.0]); b = np.array([236, 233, 255.0])
    t = np.clip(0.65 * y + 0.35 * x, 0, 1)[..., None]
    img = a * (1 - t) + b * t
    # soft accent glow top-right
    g = np.exp(-(((x - 0.92) / 0.25) ** 2 + ((y - 0.0) / 0.35) ** 2))[..., None]
    img = img * (1 - 0.35 * g) + np.array([214, 208, 255.0]) * 0.35 * g
    return Image.fromarray(img.astype(np.uint8), "RGB").convert("RGBA")

LOGO = Image.open(f"{B}/logo.png").convert("RGBA").crop(Image.open(f"{B}/logo.png").getbbox())
def logo(h):
    return LOGO.resize((round(LOGO.width * h / LOGO.height), h), Image.LANCZOS)

def pill(d, xy, text, f, fill, fg, pad=(22, 10), outline=None):
    x, y = xy
    tw = d.textlength(text, font=f); asc, desc = f.getmetrics()
    w, h = tw + pad[0] * 2, asc + desc + pad[1] * 2
    d.rounded_rectangle([x, y, x + w, y + h], radius=h / 2, fill=fill, outline=outline, width=2 if outline else 0)
    d.text((x + pad[0], y + pad[1]), text, font=f, fill=fg)
    return w, h

def scene_bg(chip):
    img = gradient()
    # shadow under the video box
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0)); sd = ImageDraw.Draw(sh)
    sd.rounded_rectangle([BOX_X, BOX_Y + 14, BOX_X + BOX_W, BOX_Y + BOX_H + 14], 22, fill=(40, 30, 120, 70))
    img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(26)))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([BOX_X - 2, BOX_Y - 2, BOX_X + BOX_W + 2, BOX_Y + BOX_H + 2], 22, fill=(255, 255, 255, 255), outline=(215, 213, 236), width=2)
    lg = logo(52); img.alpha_composite(lg, (BOX_X, 25))
    d.text((BOX_X + lg.width + 14, 33), "HandlePay", font=font("b", 30), fill=INK)
    if chip:
        f = font("s", 26)
        if "·" in chip:
            step, rest = [s.strip() for s in chip.split("·", 1)]
            w1, _ = pill(d, (BOX_X + 250, 27), step.upper(), font("b", 22), ACCENT, (255, 255, 255), pad=(18, 11))
            d.text((BOX_X + 250 + w1 + 16, 31), rest, font=f, fill=INK)
        else:
            pill(d, (BOX_X + 250, 27), chip.upper(), font("b", 22), ACCENT, (255, 255, 255), pad=(18, 11))
    f2 = font("m", 22); txt = "Live on Base mainnet"
    tw = d.textlength(txt, font=f2); x = BOX_X + BOX_W - tw - 64
    d.rounded_rectangle([x, 28, BOX_X + BOX_W, 72], 22, fill=(255, 255, 255), outline=(215, 213, 236), width=2)
    d.ellipse([x + 20, 44, x + 32, 56], fill=(34, 170, 102)); d.text((x + 42, 36), txt, font=f2, fill=INK)
    return img.convert("RGB")

def card(kind):
    img = gradient(); d = ImageDraw.Draw(img)
    if kind == "title":
        lg = logo(230); img.alpha_composite(lg, ((W - lg.width) // 2, 170))
        t = "HandlePay"; f = font("b", 120); d.text(((W - d.textlength(t, font=f)) / 2, 430), t, font=f, fill=INK)
        t = "Your social identity is your payment address."; f = font("m", 46)
        d.text(((W - d.textlength(t, font=f)) / 2, 590), t, font=f, fill=MUTED)
        f = font("s", 28); items = ["Pay by Farcaster & Telegram handle", "AI-built automations", "Executed by Reactive Network"]
        ws = [d.textlength(s, font=f) + 48 for s in items]; x = (W - sum(ws) - 24 * 2) / 2
        for s, w in zip(items, ws):
            pill(d, (x, 700), s, f, (255, 255, 255), INK, pad=(24, 14), outline=(215, 213, 236)); x += w + 24
        t = "Product demo  ·  live on Base mainnet"; f = font("m", 28)
        d.text(((W - d.textlength(t, font=f)) / 2, 820), t, font=f, fill=ACCENT)
    else:
        lg = logo(190); img.alpha_composite(lg, ((W - lg.width) // 2, 150))
        for i, (t, f, c) in enumerate([("Pay by handle.", font("b", 84), INK), ("Automate with AI.", font("b", 84), INK), ("Executed by Reactive Network.", font("b", 84), ACCENT)]):
            d.text(((W - d.textlength(t, font=f)) / 2, 380 + i * 104), t, font=f, fill=c)
        f = font("s", 40); t = "usehandlepay.vercel.app"; tw = d.textlength(t, font=f)
        pill(d, ((W - tw - 72) / 2, 740), t, f, ACCENT, (255, 255, 255), pad=(36, 18))
        t = "Live on Base mainnet  ·  Contracts unaudited — beta"; f = font("m", 26)
        d.text(((W - d.textlength(t, font=f)) / 2, 860), t, font=f, fill=MUTED)
    return img.convert("RGB")

mask = Image.new("L", (BOX_W, BOX_H), 0); ImageDraw.Draw(mask).rounded_rectangle([0, 0, BOX_W - 1, BOX_H - 1], 20, fill=255)
mask.save(f"{B}/mask.png")

# ---------- timeline ----------
timeline = []  # (scene, start, dur, [(line_idx, abs_start, dur)])
t = 0.0
for sc in SCENES:
    lines = []; cur = LEAD + (0.25 if sc.get("card") == "title" else 0)
    for i, _ in enumerate(sc["lines"]):
        d = meta[f"{sc['id']}:{i}"]["dur"]; lines.append((i, t + cur, d)); cur += d + GAP
    dur = cur - GAP + TAIL + (0.9 if sc.get("card") == "outro" else 0)
    timeline.append((sc, t, dur, lines)); t += dur
TOTAL = t
print(f"total {TOTAL:.1f}s = {int(TOTAL // 60)}:{TOTAL % 60:04.1f}")

# ---------- render clips ----------
def zoom_filter(z, src_map, dur):
    x, y, w, zstart = z
    h = w * CROP_H / 1280; Z = 1280 / w
    S = 2 * BOX_W / 1280  # cropped-source px -> upscaled px
    cx, cy = (x + w / 2) * S, (y - CROP_Y + h / 2) * S
    t0 = 0.35 if zstart is None else max(0.2, src_map(zstart))
    t0 = min(t0, max(0.2, dur - 1.5))
    u = f"clip((it-{t0:.3f})/0.9\\,0\\,1)"
    P = f"({u}*{u}*(3-2*{u}))"
    zexp = f"1+{Z - 1:.4f}*{P}"
    xexp = f"clip(({2*BOX_W/2:.1f}+({cx:.1f}-{2*BOX_W/2:.1f})*{P})-iw/zoom/2\\,0\\,iw-iw/zoom)"
    yexp = f"clip(({2*BOX_H/2:.1f}+({cy:.1f}-{2*BOX_H/2:.1f})*{P})-ih/zoom/2\\,0\\,ih-ih/zoom)"
    return f",scale={2*BOX_W}:{2*BOX_H}:flags=bicubic,zoompan=z='{zexp}':x='{xexp}':y='{yexp}':d=1:s={BOX_W}x{BOX_H}:fps={FPS}"

for sc, start, dur, lines in timeline:
    out = f"{B}/clips/{sc['id']}.mp4"
    if (ONLY and sc["id"] not in ONLY) or (not ONLY and os.path.exists(out) and os.environ.get("REUSE")):
        continue
    if sc.get("card"):
        card(sc["card"]).save(f"{B}/clips/{sc['id']}.png")
        fo = 1.0 if sc["card"] == "outro" else 0.4
        run(["ffmpeg", "-y", "-loop", "1", "-framerate", str(FPS), "-t", f"{dur:.3f}", "-i", f"{B}/clips/{sc['id']}.png",
             "-vf", f"fade=in:st=0:d=0.6,fade=out:st={dur - fo:.3f}:d={fo},format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", str(FPS), out])
        print("card", sc["id"], f"{dur:.1f}s"); continue
    scene_bg(sc.get("chip")).save(f"{B}/clips/{sc['id']}_bg.png")
    segs = sc["segs"]; src_total = sum(b - a for _, a, b in segs)
    speed = max(src_total / dur, 0.6)
    offs = []; acc = 0
    for _, a, b in segs: offs.append(acc); acc += b - a
    def src_map(ts):  # source timestamp -> output time
        for (v, a, b), o in zip(segs, offs):
            if a <= ts <= b: return (o + ts - a) / speed
        return 0.35
    args = ["ffmpeg", "-y", "-loop", "1", "-framerate", str(FPS), "-i", f"{B}/clips/{sc['id']}_bg.png", "-i", f"{B}/mask.png"]
    for v, a, b in segs: args += ["-ss", str(a), "-t", str(b - a), "-i", SRC[v]]
    bw = 400 if sc.get("delogo_wide") else 156
    pc = "0x000000" if sc.get("delogo_wide") else "0xF6F6FC"
    fc = "".join(f"[{i + 2}:v]setpts=PTS-STARTPTS,fps=60[s{i}];" for i in range(len(segs)))
    fc += "".join(f"[s{i}]" for i in range(len(segs))) + f"concat=n={len(segs)}:v=1:a=0[cat];"
    fc += f"[cat]setpts=PTS/{speed:.5f},fps={FPS},tpad=stop_mode=clone:stop_duration={dur + 1:.2f},trim=duration={dur:.3f},setpts=PTS-STARTPTS,"
    fc += f"drawbox=x=0:y=614:w={bw}:h=70:color={pc}:t=fill,crop=1280:{CROP_H}:0:{CROP_Y},scale={BOX_W}:{BOX_H}:flags=lanczos"
    if sc.get("zoom"): fc += zoom_filter(sc["zoom"], src_map, dur)
    fc += f",setsar=1,format=rgba[vid];[1:v]format=gray,loop=-1:1,trim=duration={dur:.3f}[m];[vid][m]alphamerge,fade=in:st=0:d=0.25:alpha=1,fade=out:st={dur - 0.25:.3f}:d=0.25:alpha=1[fg];"
    fc += f"[0:v][fg]overlay={BOX_X}:{BOX_Y}:shortest=1,trim=duration={dur:.3f},format=yuv420p[o]"
    run(args + ["-filter_complex", fc, "-map", "[o]", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", str(FPS), "-t", f"{dur:.3f}", out])
    print("scene", sc["id"], f"{dur:.1f}s speed {speed:.2f}x")

if ONLY: raise SystemExit(0)
# ---------- concat video ----------
with open(f"{B}/clips/list.txt", "w") as f:
    for sc, *_ in timeline: f.write(f"file '{B}/clips/{sc['id']}.mp4'\n")
run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", f"{B}/clips/list.txt", "-c", "copy", f"{B}/video_noaudio.mp4"])

# ---------- voice track ----------
import soundfile as sf
SR = 24000; voice = np.zeros(int((TOTAL + 1) * SR), dtype=np.float32)
for sc, start, dur, lines in timeline:
    for i, ts, d in lines:
        a, sr = sf.read(meta[f"{sc['id']}:{i}"]["path"], dtype="float32"); assert sr == SR
        s = int(ts * SR); voice[s:s + len(a)] += a[: len(voice) - s]
sf.write(f"{B}/voice.wav", voice, SR)

# ---------- captions (ASS) ----------
def ts(x):
    h = int(x // 3600); m = int(x % 3600 // 60); s = x % 60
    return f"{h}:{m:02d}:{s:05.2f}"
def chunks(text, n=62):
    words = text.split(); out = []; cur = ""
    for w in words:
        if len(cur) + len(w) + 1 > n and cur:
            out.append(cur); cur = w
        else:
            cur = (cur + " " + w).strip()
        if cur.endswith((".", ":", "?", "!")) and len(cur) > n * 0.45:
            out.append(cur); cur = ""
    if cur: out.append(cur)
    return out
ev = []
for sc, start, dur, lines in timeline:
    for i, t0, d in lines:
        parts = chunks(sc["lines"][i]); tot = sum(len(p) for p in parts); t = t0
        for p in parts:
            pd = d * len(p) / tot
            ev.append(f"Dialogue: 0,{ts(t)},{ts(t + pd - 0.02)},Cap,,0,0,0,,{p}")
            t += pd
ass = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Geist SemiBold,44,&H004A1317,&H004A1317,&H00FFFFFF,&H00000000,0,0,0,0,100,100,0,0,1,0,0,2,140,140,30,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
""" + "\n".join(ev) + "\n"
open(f"{B}/captions.ass", "w").write(ass)
json.dump({"total": TOTAL, "scenes": [(sc["id"], s, d) for sc, s, d, _ in timeline]}, open(f"{B}/timeline.json", "w"), indent=1)
print("done; total", TOTAL)
