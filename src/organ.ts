import cantUrl from './pipes/cant.flac'
import dolcUrl from './pipes/dolc.flac'
import bordoUrl from './pipes/bordo.flac'
import pleUrl from './pipes/ple.flac'
import ranks from './pipes/ranks.json'
export type OrganVoice = 'Orgue litúrgic' | 'Orgue suau' | 'Orgue ple'
export const organVoices: OrganVoice[] = ['Orgue litúrgic', 'Orgue suau', 'Orgue ple']

type Rank = keyof typeof ranks
type Stop = { rank: Rank; gain: number }
const urls: Record<Rank, string> = { cant: cantUrl, dolc: dolcUrl, bordo: bordoUrl, ple: pleUrl }
// Combinació de registres de cada mà. La melodia sobresurt sense tapar el cor.
const registration: Record<OrganVoice, { right: Stop; left: Stop; room: number }> = {
  'Orgue litúrgic': { right: { rank: 'cant', gain: 0.062 }, left: { rank: 'bordo', gain: 0.036 }, room: 0.11 },
  'Orgue suau': { right: { rank: 'dolc', gain: 0.058 }, left: { rank: 'bordo', gain: 0.036 }, room: 0.13 },
  'Orgue ple': { right: { rank: 'ple', gain: 0.062 }, left: { rank: 'ple', gain: 0.034 }, room: 0.11 },
}

export function createOrgan(ctx: BaseAudioContext) {
  const banks: Partial<Record<Rank, AudioBuffer>> = {}
  const pending: Partial<Record<Rank, Promise<void>>> = {}
  // Només es descodifiquen els jocs del registre triat, per estalviar memòria.
  function load(voice: OrganVoice) {
    const { right, left } = registration[voice]
    const needed = [...new Set([right.rank, left.rank])]
    return Promise.all(
      needed.map(
        (rank) =>
          (pending[rank] ??= fetch(urls[rank])
            .then(async (response) => {
              if (!response.ok) throw Error('Mostres d’orgue no disponibles')
              const bank = await ctx.decodeAudioData(await response.arrayBuffer())
              const last = ranks[rank].pipes.at(-1)!
              if (bank.duration < last.tail + last.last - 0.01) throw Error('Mostres d’orgue incompletes')
              banks[rank] = bank
            })
            .catch((error) => {
              delete pending[rank]
              throw error
            })),
      ),
    ).then(() => {})
  }
  const ready = (voice: OrganVoice) =>
    !!banks[registration[voice].right.rank] && !!banks[registration[voice].left.rank]

  // Nau d’església: la cua s’enfosqueix a mesura que s’apaga, sense ecos marcats.
  const room = ctx.createConvolver()
  const rate = ctx.sampleRate
  const impulse = ctx.createBuffer(2, Math.ceil(rate * 2.8), rate)
  let seed = 937
  for (let channel = 0; channel < 2; channel++) {
    const samples = impulse.getChannelData(channel)
    let one = 0,
      two = 0,
      energy = 0
    for (let i = Math.floor(rate * 0.016); i < samples.length; i++) {
      const t = i / rate - 0.016
      seed = (Math.imul(1664525, seed) + 1013904223) | 0
      const cut = 1 - Math.exp((-2 * Math.PI * (1100 + 6200 * Math.exp(-t / 0.45))) / rate)
      one += (seed / 2147483648 - one) * cut
      two += (one - two) * cut
      const value = two * Math.exp(-2.75 * t) * Math.min(1, t / 0.045) * Math.min(1, (2.78 - t) * 4)
      samples[i] = value
      energy += value * value
    }
    for (let i = 0; i < samples.length; i++) samples[i] /= Math.sqrt(energy)
  }
  room.normalize = false
  room.buffer = impulse
  // El limitador només actua en acords excepcionalment plens.
  const master = ctx.createDynamicsCompressor()
  master.threshold.value = -4
  master.knee.value = 3
  master.ratio.value = 12
  master.attack.value = 0.004
  master.release.value = 0.25
  master.connect(ctx.destination)
  room.connect(master)

  function connect(bus: GainNode, voice: OrganVoice) {
    // Els baixos queden directes perquè els acords seguits es distingeixin.
    const send = ctx.createBiquadFilter()
    send.type = 'highpass'
    send.frequency.value = 170
    send.Q.value = -3
    const wet = ctx.createGain()
    wet.gain.value = registration[voice].room
    bus.connect(master)
    bus.connect(send).connect(wet).connect(room)
    return () => {
      send.disconnect()
      wet.disconnect()
    }
  }

  function play(bus: GainNode, midi: number, when: number, length: number, voice: OrganVoice, hand: number) {
    const { rank, gain } = registration[voice][hand === 1 ? 'right' : 'left']
    const buffer = banks[rank]
    if (!buffer) return
    const { level, pipes } = ranks[rank]
    const sample = pipes.reduce((a, b) => (Math.abs(b.key - midi) < Math.abs(a.key - midi) ? b : a))
    const speed = (440 * 2 ** ((midi - 69) / 12)) / sample.pitch
    const [from, to] = sample.loop
    const loud = gain * level * Math.max(0.5, Math.min(1, 1 - (midi - 62) * 0.012))
    const end = when + Math.max(0.03, length)
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = speed
    source.loop = true
    source.loopStart = from
    source.loopEnd = to
    const held = ctx.createGain()
    held.gain.setValueAtTime(loud, when)
    held.gain.setValueAtTime(loud, end)
    held.gain.linearRampToValueAtTime(0, end + 0.04)
    source.connect(held).connect(bus)
    source.start(when, sample.at)
    source.stop(end + 0.05)

    // En deixar la tecla sona el final gravat del mateix tub, en fase amb la nota.
    let position = sample.at + (end - when) * speed
    if (position > to) position = from + ((position - from) % (to - from))
    const period = 1 / sample.pitch
    const ahead = (((position - sample.match) % period) + period) % period
    const tail = ctx.createBufferSource()
    tail.buffer = buffer
    tail.playbackRate.value = speed
    const release = ctx.createGain()
    const strength = loud * Math.min(1, 0.3 + length / 0.35)
    release.gain.setValueAtTime(0, end)
    release.gain.linearRampToValueAtTime(strength, end + 0.04)
    tail.connect(release).connect(bus)
    tail.start(end, sample.tail + ahead, sample.last - ahead)
    source.onended = () => held.disconnect()
    tail.onended = () => release.disconnect()
  }
  return { load, ready, play, connect }
}
