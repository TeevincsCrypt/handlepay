import json, sys, numpy as np, soundfile as sf
sys.path.insert(0, "/tmp/claude-0/reactive")
from lines import SLIDES
B="/tmp/claude-0/reactive"; meta=json.load(open(f"{B}/vo/meta.json"))
LEAD, GAP, TAIL = 0.45, 0.25, 0.55
t=0.0; slides=[]
for sid, lines in SLIDES:
    st=t; cur=t+LEAD+(0.3 if sid=="title" else 0); ls=[]
    for i,l in enumerate(lines):
        d=meta[f"{sid}:{i}"]["dur"]; ls.append({"t":round(cur,3),"d":round(d,3),"text":l}); cur+=d+GAP
    end=cur-GAP+TAIL+(1.2 if sid=="outro" else 0)
    slides.append({"id":sid,"start":round(st,3),"end":round(end,3),"lines":ls}); t=end
json.dump({"total":t,"slides":slides},open(f"{B}/timeline.json","w"),indent=1)
SR=24000; v=np.zeros(int((t+0.5)*SR),dtype=np.float32)
for s in slides:
    for i,l in enumerate(s["lines"]):
        a,sr=sf.read(meta[f"{s['id']}:{i}"]["path"],dtype="float32"); i0=int(l["t"]*SR); v[i0:i0+len(a)]+=a[:len(v)-i0]
sf.write(f"{B}/voice.wav",v,SR)
def ts(x): return f"{int(x//3600)}:{int(x%3600//60):02d}:{x%60:05.2f}"
def chunks(text,n=64):
    out=[];cur=""
    for w in text.split():
        if len(cur)+len(w)+1>n and cur: out.append(cur);cur=w
        else: cur=(cur+" "+w).strip()
        if cur.endswith((".",":","?","!")) and len(cur)>n*0.45: out.append(cur);cur=""
    if cur: out.append(cur)
    return out
ev=[]
for s in slides:
    for l in s["lines"]:
        ps=chunks(l["text"]); tot=sum(len(p) for p in ps); x=l["t"]
        for p in ps:
            pd=l["d"]*len(p)/tot; ev.append(f"Dialogue: 0,{ts(x)},{ts(x+pd-0.02)},Cap,,0,0,0,,{p}"); x+=pd
open(f"{B}/captions.ass","w").write(f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Geist SemiBold,42,&H004A1317,&H004A1317,&H00FFFFFF,&H00000000,0,0,0,0,100,100,0,0,1,0,0,2,160,160,44,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""+"\n".join(ev)+"\n")
print("total",round(t,2))
