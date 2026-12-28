#!/usr/bin/env python3
"""Repfolio HIIT original audition B / Railstrike master. Python 3, NumPy, SciPy.
No source recordings, song, or external samples. Generate the release module deterministically."""
from pathlib import Path
import base64, textwrap, hashlib
import numpy as np
from scipy import signal

S=48000
def tvec(d): return np.arange(round(S*d))/S
def amp(n): return 10**(n/20)
def db(v): return round(20*np.log10(max(v,1e-12)),2)
def rms(x): return np.sqrt(np.mean(x*x))
def norm(x): return x/(np.max(np.abs(x))+1e-12)
def band(x,lo,hi,order=2):
 return signal.sosfilt(signal.butter(order,[lo,hi],fs=S,btype='bandpass',output='sos'),x)
def shaped_noise(r,t,lo,hi):
 x=band(r.standard_normal(len(t)),lo,hi); return x/(rms(x)+1e-12)
def edge(x,a=.0012,d=.007):
 n=len(x); a=min(n,round(a*S)); d=min(n,round(d*S))
 if a: x[:a]*=.5-.5*np.cos(np.linspace(0,np.pi,a))
 if d: x[-d:]*=.5+.5*np.cos(np.linspace(0,np.pi,d))
 return x
def tap(x,delay): return np.pad(x,(round(S*delay),0))[:len(x)]
def at(parts):
 n=max(round(s*S)+len(x) for s,x in parts); y=np.zeros(n)
 for s,x in parts:
  a=round(s*S); y[a:a+len(x)]+=x
 return y
def modes(t,r,freq,weight,taus):
 out=np.zeros(len(t))
 for f,a,tau in zip(freq,weight,taus):
  # Inharmonic body modes, excited simultaneously, never played as notes.
  phase=r.uniform(-.12,.12); drift=.047*f*.008*(1-np.exp(-t/.008))
  out+=a*np.sin(2*np.pi*(t*f+drift)+phase)*np.exp(-t/tau)
 return out
def grain(t,r,lo,hi,shape):
 return shaped_noise(r,t,lo,hi)*shape
def sat(x,drive): return np.tanh(drive*x)/np.tanh(drive)
def impact(fam,seed,dur,h=.6,weight=.8,open_=1):
 r=np.random.default_rng(seed); t=tvec(dur); n=len(t)
 # Contact: leather/wood (A) or metal striking a damped rail (B). The resonant
 # mids play a mechanical role even if all energy below 350 Hz is lost.
 concrete=fam=='A'
 k=(.85+.30*h)*(1.1-.15*weight)
 if concrete:
  f=np.array([127,211,354,534,731,1129,1673])*k
  w=[.87,.65,.38,.39,.34,.23,.13]; ts=np.array([.054,.042,.036,.033,.033,.026,.020])*open_
  core=modes(t,r,f,w,ts)
  # Very short faceted skin distortion; NOT a synth kick sliding through a note.
  phase=2*np.pi*(122*t+131*.009*(-np.expm1(-t/.009)))
  core+=.51*np.sin(phase)*np.exp(-t/(.051*open_))
  body=grain(t,r,310,1120,np.exp(-t/(.037*open_)))*.54
  crack=grain(t,r,1100,3200,np.exp(-t/(.016*open_)))*(.82+.33*h)
  sand=grain(t,r,2280,6400,np.exp(-t/.008))*(.22+.15*h)
  # Skin contact blooms into mass in 4–6 ms. Transient is heard on phones.
  direct=.67*core+.63*body+.51*crack+.34*sand
  direct+=.14*tap(crack,.0044)+.125*tap(core,.0080)
 else:
  f=np.array([163,319,492,813,1237,1683,2363])*k
  w=[.78,.50,.56,.63,.46,.29,.15]; ts=np.array([.042,.035,.047,.044,.035,.025,.017])*open_
  core=modes(t,r,f,w,ts)
  col=grain(t,r,680,2080,np.exp(-t/(.031*open_)))
  lip=grain(t,r,1700,4600,np.exp(-t/(.015*open_)))
  # Frequency-modulated metal strain stays a texture, not a sustained pitch.
  flex=np.sin(2*np.pi*570*k*t+1.1*np.sin(2*np.pi*181*t))*np.exp(-t/(.028*open_))
  direct=.62*core+.34*flex+.51*col+(.37+.10*h)*lip+.15*tap(col,.0065)+.12*tap(core,.0092)
 direct=sat(direct,1.42+.24*h)
 direct=band(direct,55,5800 if concrete else 6600)
 # Short early reflections have no detached echo.
 direct+=.104*tap(direct,.0118)+.065*tap(direct,.0186)
 return norm(edge(direct,a=.0009,d=min(.010,dur/6)))
def texture(fam,seed,dur,kind):
 # 'air' is a broad, rapidly decaying weight release; 'latch' has a distinct
 # press-then-catch envelope. No tonal interval cues or speech.
 t=tvec(dur); r=np.random.default_rng(seed)
 a=shaped_noise(r,t,270 if fam=='A' else 520,1750 if fam=='A' else 2580)
 b=shaped_noise(r,t,1450,4100)
 if kind=='air':
  blend=np.exp(-t/.026)
  sh=(1-np.exp(-t/.006))*np.exp(-t/.054)
  x=sh*(a+.58*b*blend)
 elif kind=='latch':
  sh=(1-np.exp(-t/.018))*(.34+.66*t/dur)
  x=sh*(.80*a*(.35+.65*np.square(np.cos(2*np.pi*59*t)))+.28*b)
 else:
  x=(.8*a+.27*b)*(1-np.exp(-t/.016))*np.exp(-t/.072)
 return norm(edge(x,.003,.011))
def hit(fam,seed,dur,h,w,op,g=1): return g*impact(fam,seed,dur,h,w,op)
def pressure(x,dbpeak):
 x=edge(x.copy(),.00055,.004);return norm(x)*amp(dbpeak)
names=['countdown','work','halfway','rest','stage-rest','cycle-rest','manual-rest','complete']
def make(f):
 def h(s,d,q,w,o,g=1): return hit(f,s,d,q,w,o,g)
 def tex(s,d,k): return texture(f,s,d,k)
 # The entire 7-strike phrase is one event with seven equally spaced onsets:
 # no breaks, pre-roll, accent group, pitch ladder, or louder seventh.
 step=.103 if f=='A' else .099
 d=.084 if f=='A' else .086
 seven=[h(201+i,d,.79,.86,.89) for i in range(7)]
 target=float(np.median([rms(a) for a in seven]))
 seven=[a*target/rms(a) for a in seven]
 cue={}
 cue['countdown']=pressure(h(103,.086,.96,.36,.65),-9.1)
 cue['work']=pressure(at([(0,h(118,.199,.99,.91,1.57)),(.015,.38*tex(13,.120,'wide'))]),-6.45)
 cue['halfway']=pressure(at([(i*step,x) for i,x in enumerate(seven)]),-7.3)
 # A single brake/exhale is OFF; special recoveries retain the brake signature
 # then communicate a boundary by the kind of landing, not a melody.
 brake=at([(0,h(227,.131,.39,1,.70,.70)),(.006,.67*tex(331,.182,'air'))])
 cue['rest']=pressure(brake,-8.4)
 cue['stage-rest']=pressure(at([(0,.88*brake),(.132,h(229,.112,.71,.73,.73,.80))]),-8.4)
 cue['cycle-rest']=pressure(at([(0,.78*brake),(.245,h(240,.227,.36,1,1.46,.98)),(.251,.26*tex(18,.16,'wide'))]),-8.2)
 cue['manual-rest']=pressure(at([(0,.72*brake),(.054,.53*tex(359,.237,'latch')),(.292,h(238,.071,.88,.25,.54,.80))]),-8.35)
 # The only broad resolved slam. Quick paired approach, then one planted landing.
 cue['complete']=pressure(at([(0,h(248,.077,.89,.51,.70,.68)),(.092,h(205,.074,.93,.48,.72,.71)),(.237,h(219,.33,.69,1,1.94,1.06)),(.256,.42*tex(390,.24,'wide'))]),-6.6)
 return cue,step,d

def emit():
 # Byte-exact PCM to the approved B audition WAVs; a synchronous local asset
 # prevents download/decode races in the timer's gesture and sound watchdog.
 out=['// Generated by design/hiit-audio/render.py; see README.md. Do not edit samples.',
      'export const railstrikeSampleRate = 48000;',
      'export const railstrikePCM = Object.freeze({']
 for name,x in make('B')[0].items():
  pcm=np.round(np.clip(x,-1,1)*32767).astype('<i2').tobytes()
  print(name,len(pcm)//2,hashlib.sha256(pcm).hexdigest())
  lines=textwrap.wrap(base64.b64encode(pcm).decode('ascii'),120)
  out.append('  '+repr(name)+': [')
  out.extend('    '+repr(s)+',' for s in lines)
  out.append("  ].join(''),")
 out.extend(['});',''])
 dest=Path(__file__).resolve().parents[2]/'app/hiit-timer-samples.js'
 dest.write_text('\n'.join(out),encoding='utf-8')
if __name__=='__main__': emit()
