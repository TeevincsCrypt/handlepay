import hashlib, json, os, sys
import soundfile as sf
from kokoro_onnx import Kokoro
sys.path.insert(0, "/tmp/claude-0/reactive")
from lines import SLIDES, speech
SPEED=float(os.environ.get("SPEED","1.1")); V="af_heart"; OUT="/tmp/claude-0/reactive/vo"
k=Kokoro("/tmp/claude-0/tts/kokoro-q8.onnx","/tmp/claude-0/tts/voices.bin"); meta={}
for sid, lines in SLIDES:
    for i,l in enumerate(lines):
        s=speech(l); h=hashlib.sha1(f"{V}|{SPEED}|{s}".encode()).hexdigest()[:12]; p=f"{OUT}/{h}.wav"
        if not os.path.exists(p):
            a,sr=k.create(s,voice=V,speed=SPEED,lang="en-us"); sf.write(p,a,sr)
        inf=sf.info(p); meta[f"{sid}:{i}"]={"path":p,"dur":inf.frames/inf.samplerate}
json.dump(meta,open(f"{OUT}/meta.json","w"),indent=1)
print(len(meta),"lines",round(sum(m["dur"] for m in meta.values()),1),"s")
