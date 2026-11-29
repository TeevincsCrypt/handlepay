import numpy as np, wave
from scipy.signal import butter, sosfilt
SR=44100; D=30.5; N=int(SR*D); t=np.arange(N)/SR
rng=np.random.default_rng(7)
def lp(x,f): return sosfilt(butter(2,f,'low',fs=SR,output='sos'),x)
def hp(x,f): return sosfilt(butter(2,f,'high',fs=SR,output='sos'),x)
def bp(x,a,b): return sosfilt(butter(2,[a,b],'band',fs=SR,output='sos'),x)
def note(n): return 440*2**((n-69)/12)
L=np.zeros(N); R=np.zeros(N)
# --- pad: chord changes, crossfaded
chords=[(0.0,[57,60,64,67,71]),(4.7,[53,57,60,64,67]),(9.4,[57,60,64,67,71,76]),(14.2,[53,57,60,64,69]),(19.0,[48,55,59,64,67]),(23.8,[55,59,62,66,69]),(25.6,[57,60,64,67,71,76])]
for i,(st,notes) in enumerate(chords):
    en=chords[i+1][0] if i+1<len(chords) else D
    env=np.clip((t-st)/1.2,0,1)*np.clip((en+1.0-t)/1.2,0,1)
    for k,n in enumerate(notes):
        f=note(n)
        for det,side in [(-0.003,L),(0.003,R)]:
            ph=2*np.pi*f*(1+det)*t+k
            v=np.sin(ph)+0.28*np.sin(2*ph)+0.1*np.sin(3*ph)
            side+=0.045*env*v*(0.8+0.2*np.sin(2*np.pi*0.15*t+k))
L=lp(L,1600); R=lp(R,1600)
# swell the pad in the middle section
energy=np.interp(t,[0,9.0,9.4,25.0,25.6,28.4,30.5],[0.55,0.7,1.0,1.0,1.1,0.8,0.0])
L*=energy; R*=energy
# --- pulse: soft kick on beats from 9.4 to 25.6, hats from 13.4
beat=60/100
def kick(at,amp=0.55):
    i=int(at*SR); n=int(0.4*SR); tt=np.arange(n)/SR
    f=45+75*np.exp(-tt*30); ph=2*np.pi*np.cumsum(f)/SR
    s=amp*np.sin(ph)*np.exp(-tt*9)
    e=min(N,i+n); L[i:e]+=s[:e-i]; R[i:e]+=s[:e-i]
def hat(at,amp=0.05):
    i=int(at*SR); n=int(0.05*SR); s=hp(rng.standard_normal(n),7000)*np.exp(-np.arange(n)/SR*90)*amp
    e=min(N,i+n); L[i:e]+=s[:e-i]*0.8; R[i:e]+=s[:e-i]
b=9.4
while b<25.4:
    kick(b,0.42)
    if b>=13.4: hat(b+beat/2)
    b+=beat
# --- whooshes into cuts, booms on logo moments
def whoosh(end,dur=0.9,amp=0.22):
    i0=int((end-dur)*SR); n=int(dur*SR)
    nz=rng.standard_normal(n); env=np.linspace(0,1,n)**2.2
    s=bp(nz,400,5000)*env*amp
    L[i0:i0+n]+=s; R[i0:i0+n]+=s*0.9
def boom(at,amp=0.7):
    i=int(at*SR); n=int(2.2*SR); tt=np.arange(n)/SR
    f=30+40*np.exp(-tt*6); s=amp*np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-tt*2.2)
    s+=lp(rng.standard_normal(n),300)*np.exp(-tt*5)*0.25
    e=min(N,i+n); L[i:e]+=s[:e-i]; R[i:e]+=s[:e-i]
for c in [5.0,7.4,11.2,13.4,16.4,19.6,22.8,28.4]: whoosh(c,0.7,0.12)
for c in [9.4,25.6]: whoosh(c,1.4,0.26); boom(c)
# --- soft ticks on text reveals
def tick(at,f=1800,amp=0.06):
    i=int(at*SR); n=int(0.08*SR); tt=np.arange(n)/SR; s=amp*np.sin(2*np.pi*f*tt)*np.exp(-tt*60)
    L[i:i+n]+=s; R[i:i+n]+=s
for a in [0.3,1.1,3.0,3.5,5.7,6.0,6.3,17.45,18.95,19.8,20.6,26.45,28.5]: tick(a)
# --- master
fade=np.clip(t/0.4,0,1)*np.clip((D-t)/1.3,0,1)
L=np.tanh(L*1.4)*fade; R=np.tanh(R*1.4)*fade
pk=max(abs(L).max(),abs(R).max()); L*=0.89/pk; R*=0.89/pk
st=(np.stack([L,R],1)*32767).astype('<i2')
w=wave.open('music.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(st.tobytes()); w.close()
print('ok', D)
