import hashlib, json, os, sys
import soundfile as sf
from kokoro_onnx import Kokoro
sys.path.insert(0, os.path.dirname(__file__))
from scenes import SCENES, speech

VOICE = os.environ.get("VOICE", "af_heart")
SPEED = float(os.environ.get("SPEED", "1.05"))
OUT = "/tmp/claude-0/demo/build/vo"
os.makedirs(OUT, exist_ok=True)
k = Kokoro("/tmp/claude-0/tts/kokoro-q8.onnx", "/tmp/claude-0/tts/voices.bin")
meta = {}
for sc in SCENES:
    for i, line in enumerate(sc["lines"]):
        s = speech(line)
        h = hashlib.sha1(f"{VOICE}|{SPEED}|{s}".encode()).hexdigest()[:12]
        p = f"{OUT}/{h}.wav"
        if not os.path.exists(p):
            audio, sr = k.create(s, voice=VOICE, speed=SPEED, lang="en-us")
            sf.write(p, audio, sr)
        info = sf.info(p)
        meta[f"{sc['id']}:{i}"] = {"path": p, "dur": info.frames / info.samplerate}
json.dump(meta, open(f"{OUT}/meta.json", "w"), indent=1)
tot = sum(m["dur"] for m in meta.values())
print(f"{len(meta)} lines, {tot:.1f}s of speech")
