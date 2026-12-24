import bankUrl from './pipes/organ.wav'
export type OrganVoice = 'Orgue litúrgic' | 'Orgue suau' | 'Orgue ple'
export const organVoices: OrganVoice[] = ['Orgue litúrgic', 'Orgue suau', 'Orgue ple']

export function createOrgan(ctx: BaseAudioContext) {

  let bank: AudioBuffer
  let pending: Promise<void> | undefined
  function load() {
    pending ??= fetch(bankUrl).then(async response => {
      if (!response.ok) throw Error('Banc d’orgue no disponible')
      bank = await ctx.decodeAudioData(await response.arrayBuffer())
      if (bank.duration < 125.99) throw Error('Banc d’orgue incomplet')
    }).catch(error => { pending = undefined; throw error })
    return pending
  }

  // Reflexions primerenques i cua estèreo difusa. Les freqüències altes s’apaguen abans.
  const room = ctx.createConvolver()
  const rate = ctx.sampleRate
  const impulse = ctx.createBuffer(2, Math.ceil(rate * 2.85), rate)
  let seed = 937
  for (let channel = 0; channel < 2; channel++) {
    const samples = impulse.getChannelData(channel)
    let smooth = 0
    for (let i = Math.floor(rate * .03); i < samples.length; i++) {
      const t = i / rate - .03
      seed = Math.imul(1664525, seed) + 1013904223 | 0
      const noise = seed / 2147483648
      smooth += (noise - smooth) * (1 - Math.exp(-13500 / rate))
      samples[i] = (smooth * Math.exp(-2.55 * t) + noise * .09 * Math.exp(-6 * t))
        * Math.min(1, t * 32) * 1.65 / Math.sqrt(rate)
    }
    for (const [time,level] of [[.021,.11],[.039,-.085],[.059,.063],[.087,.052]]) {
      samples[Math.round(rate * (time + channel * .0041))] += level
    }
  }
  room.normalize = false
  room.buffer = impulse
  const master = ctx.createDynamicsCompressor()
  master.threshold.value = -5
  master.knee.value = 2
  master.ratio.value = 15
  master.attack.value = .002
  master.release.value = .22
  master.connect(ctx.destination)
  const wet = ctx.createGain()
  wet.gain.value = .51
  room.connect(wet).connect(master)

  function connect(bus: GainNode, voice: OrganVoice) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.value = 46
    filter.Q.value = -3
    bus.connect(filter)
    filter.connect(master)
    // Let bass fundamentals stay direct so successive chords remain clear.
    const send = ctx.createBiquadFilter()
    send.type = 'highpass'
    send.frequency.value = voice === 'Orgue litúrgic' ? 185 : 135
    send.Q.value = -3
    filter.connect(send).connect(room)
    return () => { filter.disconnect(); send.disconnect() }
  }

  function play(bus: GainNode, midi: number, when: number, length: number, voice: OrganVoice, hand: number) {
    if (voice === 'Orgue litúrgic') {
      // Two manuals: a rounded stopped diapason under an 8' principal.
      // Add only a trace of 4' flute to the melody, tapering in the treble.
      if (hand === 1) {
        pipe(bus, midi, when, length, 1, .302)
        const flute = .064 * Math.min(1, Math.max(0, (84 - midi) / 17))
        if (flute > 0) pipe(bus, midi + 12, when + .009, length, 0, flute)
      } else {
        pipe(bus, midi, when, length, 0, midi < 52 ? .218 : .186)
      }
    } else {
      pipe(bus, midi, when, length, voice === 'Orgue suau' ? 0 : 2, hand === 1 ? .33 : .20)
    }
  }

  function pipe(bus: GainNode, midi: number, when: number, length: number, rank: number, gain: number) {
    const index = Math.max(0, Math.min(20, Math.round((midi - 36) / 3)))
    const offset = (rank * 21 + index) * 2
    const root = 440 * 2 ** ((36 + index * 3 - 69) / 12)
    const source = ctx.createBufferSource()
    source.buffer = bank
    source.playbackRate.value = 440 * 2 ** ((midi - 69) / 12) / (Math.round(root * 1.5) / 1.5)
    source.loop = true
    source.loopStart = offset + .5
    source.loopEnd = offset + 2
    const pan = ctx.createStereoPanner()
    pan.pan.value = .18 * Math.sin(midi * 1.7)
    const envelope = ctx.createGain()
    const level = gain * Math.max(.68, Math.min(1, 1 - (midi - 60) * .01))
    const end = when + Math.max(.025, length)
    const g = envelope.gain
    g.setValueAtTime(0, when)
    g.linearRampToValueAtTime(level, when + .018)
    g.setValueAtTime(level, end)
    g.setTargetAtTime(0, end, .029)
    g.setValueAtTime(level * Math.exp(-6), end + .174)
    g.linearRampToValueAtTime(0, end + .19)
    source.connect(envelope).connect(pan).connect(bus)
    source.start(when, offset)
    source.stop(end + .2)
  }
  return { load, play, connect }
}
