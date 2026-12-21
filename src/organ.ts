// VCSL Pipe Organ · Simon Dalzell (Ivy Audio) i Versilian Studios · CC0.
// Cada banc estèreo conté set atacs separats per terceres menors.
import ends from './pipes/loops.json'
import suau0 from './pipes/suau0.mp3'
import suau1 from './pipes/suau1.mp3'
import suau2 from './pipes/suau2.mp3'
import ple0 from './pipes/ple0.mp3'
import ple1 from './pipes/ple1.mp3'
import ple2 from './pipes/ple2.mp3'

const urls = { suau0, suau1, suau2, ple0, ple1, ple2 }
type Bank = keyof typeof urls
export type OrganVoice = 'Orgue litúrgic' | 'Orgue suau' | 'Orgue ple'
export const organVoices: OrganVoice[] = ['Orgue litúrgic', 'Orgue suau', 'Orgue ple']

// Match the stereo waveform across each sustain splice once at load time.
// The tail fades into the lead-in to the loop, preserving the original attack.
function prepare(buffer:AudioBuffer,key:Bank) {
  const rate=buffer.sampleRate
  const pad=buffer.duration>24.53?1105/44100:0
  const channels=Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c))
  return ends[key].map((frame,slot)=>{
    const offset=Math.round((slot*3.5+pad)*rate)
    const start=offset+Math.round(1.12*rate)
    const end=offset+Math.round(frame/44100*rate)
    const fade=Math.round(.096*rate)
    const search=Math.round(.009*rate)
    let cut=end,best=-Infinity
    for(let d=-search;d<=search;d++){
      let ab=0,power=0
      for(const data of channels)for(let k=1;k<=fade;k+=19){
        const a=data[start-k],b=data[end+d-k]
        ab+=a*b
        power+=a*a+b*b
      }
      const correlation=2*ab/(power+1e-12)
      if(correlation>best){best=correlation;cut=end+d}
    }
    for(let j=1;j<=fade;j++){
      const f=.5-.5*Math.cos(Math.PI*j/fade)
      const norm=1/Math.sqrt(1-2*f*(1-f)*(1-Math.max(0,best)))
      for(const data of channels)data[cut-j]=norm*(data[cut-j]*f+data[start-j]*(1-f))
    }
    // Align the first audible breath of slow-speaking pipes.
    let attack=0
    for(let ms=0;ms<80;ms+=5){
      const a=offset+Math.round(rate*ms/1000)
      let energy=0
      const window=Math.round(rate*.01)
      for(const data of channels)for(let j=a;j<a+window;j++)energy+=data[j]*data[j]
      if(energy/(window*channels.length)>.00085)break
      attack=ms
    }
    return {start:start/rate,end:cut/rate,offset:offset/rate+attack/1000}
  })
}

// Una sola càrrega per context, tant per al cançoner com per a les progressions.
export function createOrgan(ctx: BaseAudioContext) {
  const buffers = new Map<Bank, {buffer:AudioBuffer;loops:ReturnType<typeof prepare>}>()
  let pending: Promise<void> | undefined
  function load() {
    pending ??= Promise.all((Object.keys(urls) as Bank[]).map(async (key) => {
      if (buffers.has(key)) return
      const response = await fetch(urls[key])
      if (!response.ok) throw Error('Banc d’orgue no disponible')
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer())
      if (buffer.duration < 24.4) throw Error('Banc d’orgue incomplet')
      buffers.set(key,{buffer,loops:prepare(buffer,key)})
    })).then(() => {}).catch((error) => { pending = undefined; throw error })
    return pending
  }

  // Reflexions primerenques i cua estèreo difusa. Les freqüències altes s’apaguen abans.
  const room = ctx.createConvolver()
  const rate = ctx.sampleRate
  const impulse = ctx.createBuffer(2, Math.ceil(rate * 1.85), rate)
  let seed = 937
  for (let channel = 0; channel < 2; channel++) {
    const samples = impulse.getChannelData(channel)
    let smooth = 0
    for (let i = Math.floor(rate * .03); i < samples.length; i++) {
      const t = i / rate - .03
      seed = Math.imul(1664525, seed) + 1013904223 | 0
      const noise = seed / 2147483648
      smooth += (noise - smooth) * (1 - Math.exp(-19000 / rate))
      samples[i] = (smooth * Math.exp(-3.55 * t) + noise * .19 * Math.exp(-6 * t))
        * Math.min(1, t * 32) * 1.27 / Math.sqrt(rate)
    }
    for (const [time,level] of [[.021,.11],[.039,-.085],[.059,.063],[.087,.052]]) {
      samples[Math.round(rate * (time + channel * .0041))] += level
    }
  }
  room.normalize = false
  room.buffer = impulse
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -7
  limiter.knee.value = 5
  limiter.ratio.value = 8
  limiter.attack.value = .003
  limiter.release.value = .27
  limiter.connect(ctx.destination)
  room.connect(limiter)

  function connect(bus: GainNode, voice: OrganVoice) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = voice === 'Orgue ple' ? 9400 : voice === 'Orgue suau' ? 5500 : 6800
    filter.Q.value = -3
    bus.connect(filter)
    filter.connect(limiter)
    filter.connect(room)
    return () => filter.disconnect()
  }

  function play(bus: GainNode, midi: number, when: number, length: number, voice: OrganVoice, hand: number) {
    const i = Math.max(0, Math.min(20, Math.round((midi - 36) / 3)))
    const root = 36 + i * 3
    const slot = i % 7
    const envelope = ctx.createGain()
    const level = hand === 1 ? .81 : .46
    const stop = when + Math.max(.02, length)
    const release = .245 + Math.max(0, 60 - midi) * .002
    envelope.gain.setValueAtTime(0, when)
    const rise=Math.min(.018,length*.4)
    envelope.gain.linearRampToValueAtTime(level*1.14,when+rise)
    envelope.gain.linearRampToValueAtTime(level,when+Math.min(.14,length*.85))
    envelope.gain.setValueAtTime(level, stop)
    envelope.gain.setTargetAtTime(0, stop, release / 5)
    envelope.connect(bus)

    function pipe(rank: 'ple'|'suau', weight: number) {
      const key = (rank + Math.floor(i / 7)) as Bank
      const source = ctx.createBufferSource()
      const {buffer,loops}=buffers.get(key)!
      const loop=loops[slot]
      source.buffer=buffer
      source.playbackRate.value = 2 ** ((midi - root) / 12)
      source.loop = true
      source.loopStart = loop.start
      source.loopEnd = loop.end
      const mix = ctx.createGain()
      mix.gain.value = weight
      source.connect(mix).connect(envelope)
      source.start(when, loop.offset)
      source.stop(stop + release * 1.5)
    }
    if (voice === 'Orgue litúrgic') {
      // Més presència a la melodia, fons discrets als acords.
      pipe('suau', hand === 1 ? .91 : .94)
      pipe('ple', hand === 1 ? .43 : .25)
    } else if (voice === 'Orgue ple') pipe('ple', 1)
    else pipe('suau', .88)
  }
  return { load, play, connect }
}
