"""Prepare the organ registrations from the GrandOrgue demo sample set (Lars Palo, CC BY-SA 2.5).

Usage: python3 prepare.py FOLDER_WITH_DECODED_WAVS   (needs numpy, scipy and ffmpeg)
The files in the .orgue package are WavPack. Decode each one with wvunpack first.
"""
import json, pathlib, struct, subprocess, sys
import numpy as np
from scipy.io import wavfile
from scipy.interpolate import CubicSpline
from scipy.ndimage import uniform_filter1d
from scipy.signal import resample_poly

root = pathlib.Path(__file__).parent
source = pathlib.Path(sys.argv[1])
SR = 44100
RELEASE = 1.5  # seconds of recorded release
ATTACK = .07   # latest moment at which a pipe reaches half of its level
OUT = 32000
folders = dict(montre='Montre8', bordo='Bourdon8', flauta='FlHarm8', octavi='Octavin2')

# Registrations: stop, level and transposition of the key. One recording per
# registration keeps the pipes in phase and needs a single voice per note.
registrations = dict(
    cant=[('montre', 1, 0), ('flauta', .62, 0), ('bordo', .25, 0)],
    dolc=[('flauta', 1, 0), ('bordo', .8, 0)],
    bordo=[('bordo', 1, 0), ('montre', .16, 0)],
    ple=[('montre', 1, 0), ('flauta', .45, 0), ('montre', .5, 12), ('octavi', .16, 0)],
)

def read(path):
    b = path.read_bytes()
    p, loops, cue, data = 12, [], 0, b''
    while p + 8 <= len(b):
        name, n = b[p:p+4], struct.unpack('<I', b[p+4:p+8])[0]
        d = b[p+8:p+8+n]
        if name == b'data': data = d
        if name == b'smpl':
            for k in range(struct.unpack('<9I', d[:36])[7]):
                loops.append(struct.unpack('<6I', d[36+24*k:60+24*k])[2:4])
        if name == b'cue ': cue = struct.unpack('<6I', d[4:28])[5]
        p += 8 + n + n % 2
    return np.frombuffer(data, '<i2').reshape(-1, 2) / 32768, loops, cue

def levels(x, f):
    """Level of each harmonic in dB, both channels together."""
    out = []
    w = np.hanning(len(x))
    s = sum(abs(np.fft.rfft(x[:, c] * w))**2 for c in (0, 1))
    k = len(x) / SR
    for h in range(1, int(min(24, 15000 / f)) + 1):
        a, b = int((h*f - .3*f) * k), int((h*f + .3*f) * k) + 1
        out.append(10*np.log10(s[a:b].sum() / w.sum()**2 + 1e-14))
    return np.array(out)

def voiced(rank, folder):
    """Read a stop and bring each pipe towards the average of its neighbours."""
    pipes = {}
    for path in sorted((source / folder).glob('*.wav')):
        key = int(path.name[:3])
        x, loops, cue = read(path)
        # Prefer the earliest loop that lasts at least a second.
        a, b = min(loops, key=lambda l: (l[1]-l[0] < SR, l[1]))
        b += 1
        near = 440 * 2**((key - 69 + (24 if rank == 'octavi' else 0)) / 12)
        s = x[a:b].mean(1)
        spec = abs(np.fft.rfft(s * np.hanning(b - a)))
        lo, hi = int(near*.96*(b-a)/SR), int(near*1.04*(b-a)/SR) + 2
        pipes[key] = dict(x=x, a=a, b=b, cue=cue, f=(lo + spec[lo:hi].argmax())*SR/(b-a))
    keys = np.array(list(pipes))
    tab = np.full((len(keys), 24), np.nan)
    for i, p in enumerate(pipes.values()):
        l = levels(p['x'][p['a']:p['b']], p['f'])
        tab[i, :len(l)] = l - 10*np.log10(np.sum(10**(l/10)))
    for i, (key, p) in enumerate(pipes.items()):
        w = np.exp(-.5*((keys - key)/9)**2)[:, None] * ~np.isnan(tab)
        goal = np.nansum(w*np.nan_to_num(tab), 0) / np.maximum(w.sum(0), 1e-9)
        n = int((~np.isnan(tab[i])).sum())
        gain = np.clip(goal[:n] - tab[i, :n], -9, 9)
        x, a, b, f = p['x'], p['a'], p['b'], p['f']
        size = 1 << int(np.ceil(np.log2(len(x) + SR)))
        freq = np.fft.rfftfreq(size, 1/SR)
        curve = np.interp(freq, f*np.arange(0, n+1), np.r_[gain[0], gain])
        # Remove the rumble of the room and the blower below each pipe.
        rumble = 1 / np.sqrt(1 + (.55*f / np.maximum(freq, 1))**8)
        filt = (10**(curve/20) * rumble)[:, None]
        x = np.fft.irfft(np.fft.rfft(x, size, axis=0)*filt, size, axis=0)[:len(x)]
        x /= np.sqrt(np.mean(x[a:b]**2))
        env = np.sqrt(uniform_filter1d((x**2).mean(1), 440))
        first = max(0, int(np.argmax(env > .08)) - int(.006*SR), int(np.argmax(env > .5) - ATTACK*SR))
        p.update(x=x, first=first)
    return pipes

def held(p, size):
    """The pipe from its attack, sustained with its own loop."""
    x, a, b, first = p['x'], p['a'], p['b'], p['first']
    n = min(int(.03*SR), a - first)
    t = np.linspace(0, 1, n)[:, None]
    body = x[first:b].copy()
    body[-n:] = body[-n:]*(1-t) + x[a-n:a]*t
    while len(body) < size + SR:
        body = np.concatenate([body, body[a-first:b-first]])
    return body

def retune(x, ratio):
    at = np.arange(int((len(x)-2)/ratio)) * ratio
    return CubicSpline(np.arange(len(x)), x)(at)

def align(ref, x, period):
    """Shift of up to one period that puts x in phase with ref."""
    return int(np.argmax([np.sum(ref*x[k:k+len(ref)]) for k in range(int(np.ceil(period)))]))

stops = {name: voiced(name, folder) for name, folder in folders.items()}
index = {}
for name, stack in registrations.items():
    parts, pos, entries = [], 0, []
    for key in sorted(k for k in stops['montre'] if k <= 91):
        base = stops[stack[0][0]]
        lead = base[key if key in base else key + 12]
        f = lead['f'] * (1 if key in base else .5)
        period = SR/f
        # The new loop keeps a whole number of periods, about 1.3 s.
        start = int(.9*SR)
        span = round(round(1.3*f)*period)
        size = start + span + SR
        mid = start + span//2
        m = int(max(.03*SR, 3*period))
        body, tail = None, None
        for rank, gain, up in stack:
            pipes = stops[rank]
            note = key + up
            k = min(pipes, key=lambda q: (abs(q - note) + (q % 12 != note % 12)*20))
            p = pipes[k]
            harmonic = 2**(up/12) * (4 if rank == 'octavi' else 1)
            ratio = f*harmonic/p['f']
            y = retune(held(p, int(size*ratio) + SR), ratio)
            shift = 0 if body is None else align(body[mid:mid+4*m], y[mid:], period)
            y = y[shift:shift+size]
            end = retune(p['x'][p['cue']:p['cue']+int((RELEASE+.4)*SR*ratio)], ratio)
            end = end[align(y[mid:mid+m], end, period):]
            end = end * np.clip(np.sqrt(np.mean(y[mid:mid+m]**2)/np.mean(end[:m]**2)), .7, 1.4)
            end = np.pad(end, ((0, max(0, int((RELEASE+.1)*SR) - len(end))), (0, 0)))[:int((RELEASE+.1)*SR)]
            body = y*gain if body is None else body + y*gain
            tail = end*gain if tail is None else tail + end*gain
        a, b = start, start + span
        level = np.sqrt(np.mean(body[a:b]**2))
        body, tail = body/level, tail/level
        n = int(.25*SR)
        t = np.linspace(0, 1, n)[:, None]
        body[b-n:b] = body[b-n:b]*(1-t) + body[a-n:a]*t
        body = np.concatenate([body[:b], body[a:a+64]])
        n = int(.01*SR)
        body[:n] *= (1 - np.cos(np.linspace(0, np.pi, n))[:, None])/2
        n = int(.6*SR)
        tail[-n:] *= (np.cos(np.linspace(0, np.pi, n))[:, None] + 1)/2
        gap = np.zeros((441, 2))
        sec = lambda n: round(n/SR, 6)
        entries.append(dict(key=key, pitch=round(f, 4), at=sec(pos), loop=[sec(pos+a), sec(pos+a+span)],
            match=sec(pos+mid), tail=sec(pos+len(body)+len(gap)), last=sec(len(tail))))
        parts += [body, gap, tail, gap]
        pos += len(body) + len(tail) + 2*len(gap)
    y = resample_poly(np.concatenate(parts), 320, 441, axis=0)
    scale = .97 / abs(y).max()
    print(name, len(entries), 'notes', round(len(y)/OUT, 1), 's', 'level', round(1/scale, 4))
    tmp = root / (name + '.tmp.wav')
    wavfile.write(tmp, OUT, np.round(y*scale*32767).astype('<i2'))
    subprocess.check_call(['ffmpeg', '-v', 'error', '-y', '-i', str(tmp), '-compression_level', '12', str(root/(name+'.flac'))])
    tmp.unlink()
    index[name] = dict(level=round(1/scale, 4), pipes=entries)
(root/'ranks.json').write_text(json.dumps(index, separators=(',', ':'))+'\n')
