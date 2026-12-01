"""Original, light background bed (synthesized): Am–F–C–G at 92 bpm, pad + e-piano arpeggio + soft beat."""
import json, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt

SR = 44100
D = float(sys.argv[1]) if len(sys.argv) > 1 else json.load(open("/tmp/claude-0/demo/build/timeline.json"))["total"]
N = int(SR * (D + 1)); t = np.arange(N) / SR
rng = np.random.default_rng(11)
def lp(x, f): return sosfilt(butter(2, f, "low", fs=SR, output="sos"), x)
def hp(x, f): return sosfilt(butter(2, f, "high", fs=SR, output="sos"), x)
def hz(n): return 440 * 2 ** ((n - 69) / 12)
L = np.zeros(N); R = np.zeros(N)
bpm = 92; beat = 60 / bpm; bar = 4 * beat
prog = [[57, 60, 64, 69], [53, 57, 60, 65], [48, 55, 60, 64], [55, 59, 62, 67]]  # Am F C G
bass = [45, 41, 36, 43]
nbars = int(D / bar) + 2

def add(sig, at, pan=0.0):
    i = int(at * SR); e = min(N, i + len(sig))
    if i >= N: return
    L[i:e] += sig[: e - i] * (1 - pan) ; R[i:e] += sig[: e - i] * (1 + pan)

# pad (whole bars, crossfaded)
for b in range(nbars):
    ch = prog[b % 4]; st = b * bar; n = int((bar + 1.0) * SR); tt = np.arange(n) / SR
    env = np.minimum(1, tt / 0.8) * np.minimum(1, np.maximum(0, (bar + 1.0 - tt) / 1.0))
    s = np.zeros(n)
    for k, m in enumerate(ch):
        f = hz(m)
        s += np.sin(2 * np.pi * f * 1.002 * tt + k) + np.sin(2 * np.pi * f * 0.998 * tt) * 0.8 + 0.15 * np.sin(4 * np.pi * f * tt)
    add(lp(s, 1400) * env * 0.018, st)

# e-piano arpeggio, 8th notes, starts bar 2
pattern = [0, 2, 1, 3, 2, 1, 3, 2]
for b in range(2, nbars):
    ch = prog[b % 4]
    for j, idx in enumerate(pattern):
        m = ch[idx] + 12; f = hz(m); n = int(1.2 * SR); tt = np.arange(n) / SR
        s = (np.sin(2 * np.pi * f * tt) + 0.35 * np.sin(2 * np.pi * 2 * f * tt) * np.exp(-tt * 9)) * np.exp(-tt * 3.2)
        vel = 0.030 * (1.0 if j % 2 == 0 else 0.75)
        add(s * vel, b * bar + j * beat / 2, pan=0.25 if j % 2 else -0.25)

# sub bass on beats 1 and 3, from bar 4
for b in range(4, nbars):
    f = hz(bass[b % 4])
    for k in (0, 2):
        n = int(beat * 1.8 * SR); tt = np.arange(n) / SR
        s = np.sin(2 * np.pi * f * tt) * np.minimum(1, tt / 0.01) * np.exp(-tt * 1.6)
        add(s * 0.06, b * bar + k * beat)

# soft kick + shaker, from bar 4, rest in last 3 bars
end_beat = nbars - 3
for b in range(4, end_beat):
    for k in range(4):
        at = b * bar + k * beat
        if k in (0, 2):
            n = int(0.35 * SR); tt = np.arange(n) / SR
            f = 50 + 70 * np.exp(-tt * 35); s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 10)
            add(s * 0.16, at)
        n = int(0.06 * SR); s = hp(rng.standard_normal(n), 6500) * np.exp(-np.arange(n) / SR * 70)
        add(s * 0.018, at + beat / 2, pan=0.3)

mix = np.stack([L, R], 1)[: int(SR * D)]
fade_in = np.minimum(1, np.arange(len(mix)) / (SR * 2.5)); fade_out = np.minimum(1, (len(mix) - np.arange(len(mix))) / (SR * 4))
mix *= (fade_in * fade_out)[:, None]
mix /= np.abs(mix).max() / 0.8
sf.write("/tmp/claude-0/demo/build/music.wav", mix, SR)
print("music", D)
