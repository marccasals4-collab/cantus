"""Rebuild the organ bank from the CC0 VCSL clips. Requires ffmpeg, numpy, scipy."""
import pathlib, subprocess, numpy as np
from scipy.io import wavfile
from scipy.signal import fftconvolve
root = pathlib.Path(__file__).parent
rate=22050
bank=[]; profiles={}
for rank in ('suau','ple'):
 for i in range(21):
  if i%7==0:
   raw=subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(root/f'{rank}{i//7}.mp3'),'-f','f32le','-ac','1','-ar',str(rate),'-'])
   clips=np.frombuffer(raw,'<f4').reshape(7,-1)
  x=clips[i%7][:rate*3]
  f=440*2**((36+i*3-69)/12)
  t=np.arange(len(x))/rate
  spectrum=abs(np.fft.rfft(x*np.hanning(len(x)),rate*10))
  lo,hi=round(f*9.85),round(f*10.15)
  pitch=(lo+spectrum[lo:hi].argmax())/10
  print(rank,36+i*3,round(f,2),pitch,round(spectrum[lo:hi].max()/max(spectrum),3))
  # Track each partial separately. Keep the attack and slow changes in wind.
  window=np.hanning(round(rate*max(.055,5/f)))
  partials=[]
  for h in range(1,13):
   if h*f>7800:
    partials.append(t*0)
    continue
   a=abs(fftconvolve(x*np.exp(-2j*np.pi*h*pitch*t),window/window.sum(),mode='same'))
   partials.append(a)
  a=np.array(partials)
  energy=np.linalg.norm(a,axis=0)
  onset=np.argmax(energy>.15*np.median(energy[rate:2*rate]))
  start=max(0,min(onset-220,int(rate*.48)))
  a=a[:,start:start+rate*5//2]
  profiles[rank,i]=a
for mode in ('soft','principal','full'):
 for i in range(21):
  f=440*2**((36+i*3-69)/12)
  t=np.arange(rate*2)/rate
  y=t*0
  # The last 1.5 s contain a whole number of periods.
  tuned=round(f*1.5)/1.5
  for h in range(1,13):
   if f*h>7800: continue
   soft=[1,.041,.147,.027,.023,.009,.006,.003,.001,0,0,0]
   principal=[1,.235,.185,.092,.045,.024,.014,.008,.004,.002,.001,.0005]
   full=[1,.58,.32,.21,.115,.076,.05,.032,.019,.012,.008,.004]
   weight=dict(soft=soft,principal=principal,full=full)[mode][h-1]
   a=profiles['suau' if mode=='soft' or h==1 else 'ple',i][h-1]
   ref=np.median(a[rate:rate*2])
   env=np.clip(a/max(ref,1e-10),0,1.35)
   # Keep weak or unstable partials from pulsing in sustained chords.
   mix=np.clip((np.arange(len(a))/rate-.065)*6,0,1)
   env=env*(1-.88*mix)+.88*mix
   env=.50*env+.50*np.minimum(1,np.arange(len(a))/(rate*.048))
   env*=np.sin(np.minimum(1,np.arange(len(a))/(rate*.042))*np.pi/2)**2
   blend=np.clip((t-1.72)/.28,0,1)
   gain=(1-blend)*env[:len(t)]+blend*env[np.maximum(0,np.arange(len(t))-rate*3//2)]
   y+=gain*weight*np.sin(2*np.pi*t*tuned*h+.8*np.sin(i*12.3+h*4.8)+h*h*.78)/np.sqrt(1+(f*h/3450)**6)
  y*=.22/np.std(y[rate:])
  assert abs(y).max()<.999
  bank.append(y)
wavfile.write(root/'organ.wav',rate,np.round(np.concatenate(bank)*32767).astype('<i2'))
