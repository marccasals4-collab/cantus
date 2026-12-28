import cantUrl from './pipes/cant.flac'
import dolcUrl from './pipes/dolc.flac'
import bordoUrl from './pipes/bordo.flac'
import pleUrl from './pipes/ple.flac'
import ranks from './pipes/ranks.json' with { type: 'json' }
import MixerWorker from './mixer.worker?worker&inline'
import { BLOCK, type Note, type Rank } from './mixer'
import type { Order, Piece } from './mixer.worker'

export type OrganVoice = 'Orgue litúrgic' | 'Orgue suau' | 'Orgue ple'
export const organVoices: OrganVoice[] = ['Orgue litúrgic', 'Orgue suau', 'Orgue ple']

type Stop = { rank: Rank; gain: number }
const urls: Record<Rank, string> = { cant: cantUrl, dolc: dolcUrl, bordo: bordoUrl, ple: pleUrl }
// Combinació de registres de cada mà. La melodia sobresurt sense tapar el cor.
const registration: Record<OrganVoice, { right: Stop; left: Stop; room: number }> = {
  'Orgue litúrgic': { right: { rank: 'cant', gain: 0.062 }, left: { rank: 'bordo', gain: 0.036 }, room: 0.24 },
  'Orgue suau': { right: { rank: 'dolc', gain: 0.058 }, left: { rank: 'bordo', gain: 0.036 }, room: 0.27 },
  'Orgue ple': { right: { rank: 'ple', gain: 0.062 }, left: { rank: 'ple', gain: 0.034 }, room: 0.24 },
}

// Segons de so preparat per endavant. Un mòbil ocupat amb una altra cosa no el talla.
const reserve = 4

export function createOrgan(ctx: BaseAudioContext) {
  const rate = ctx.sampleRate
  const banks = new Set<Rank>()
  const pending: Partial<Record<Rank, Promise<void>>> = {}
  const worker = new MixerWorker()
  const send = (order: Order, transfer: Transferable[] = []) => worker.postMessage(order, transfer)
  let streams = 0
  let receive: ((piece: Piece) => void) | undefined
  let fail: (() => void) | undefined
  worker.onmessage = ({ data }: MessageEvent<Piece>) => receive?.(data)
  worker.onerror = () => fail?.()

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
              const left = bank.getChannelData(0).slice(),
                right = bank.getChannelData(1).slice()
              send({ kind: 'bank', rank, samples: [left, right] }, [left.buffer, right.buffer])
              banks.add(rank)
            })
            .catch((error) => {
              delete pending[rank]
              throw error
            })),
      ),
    ).then(() => {})
  }
  const ready = (voice: OrganVoice) =>
    banks.has(registration[voice].right.rank) && banks.has(registration[voice].left.rank)

  // El limitador només actua en acords excepcionalment plens.
  const master = ctx.createDynamicsCompressor()
  master.threshold.value = -4
  master.knee.value = 3
  master.ratio.value = 12
  master.attack.value = 0.004
  master.release.value = 0.25
  master.connect(ctx.destination)

  // Reproducció contínua per blocs. El temps comença a zero quan sona el primer.
  function stream(out: GainNode, voice: OrganVoice, broken: () => void) {
    const id = ++streams
    let notes: Note[] = [],
      origin: number | undefined,
      made = 0,
      asked = 0
    out.connect(master)
    send({ kind: 'start', id, rate, room: registration[voice].room })
    fail = broken
    receive = (piece) => {
      if (piece.id !== id) return
      const soon = ctx.currentTime + 0.05
      // Si el mòbil no arriba a temps, la música s’espera en lloc de trencar-se.
      if (origin === undefined || origin + piece.at < ctx.currentTime + 0.01)
        origin = Math.round((soon - piece.at) * rate) / rate
      const [left, right] = piece.samples
      const buffer = ctx.createBuffer(2, left.length, rate)
      buffer.getChannelData(0).set(left)
      buffer.getChannelData(1).set(right)
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.connect(out)
      source.start(origin + piece.at)
      made = piece.at + left.length / rate
    }
    const now = () => (origin === undefined ? 0 : Math.max(0, Math.min(made, ctx.currentTime - origin)))
    return {
      now,
      play(midi: number, at: number, length: number, hand: number) {
        notes.push({ ...registration[voice][hand === 1 ? 'right' : 'left'], midi, at, length })
      },
      // Demana més so quan ja ha arribat l’anterior. «schedule» hi afegeix les notes que falten.
      pump(schedule: (until: number) => void) {
        const blocks = Math.round((asked * rate) / BLOCK)
        if (made < asked - 0.001 || asked - now() > reserve) return
        asked = ((blocks + (blocks < 8 ? 4 : 8)) * BLOCK) / rate
        schedule(asked)
        send({ kind: 'more', id, notes, until: asked })
        notes = []
      },
      close() {
        if (streams === id) receive = fail = undefined
      },
    }
  }
  return { load, ready, stream }
}
