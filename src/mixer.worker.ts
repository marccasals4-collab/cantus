import { BLOCK, churchImpulse, createMixer, type Channels, type Note, type Rank } from './mixer'

export type Order =
  | { kind: 'bank'; rank: Rank; samples: Channels }
  | { kind: 'start'; id: number; rate: number; room: number }
  | { kind: 'more'; id: number; notes: Note[]; until: number }
export type Piece = { id: number; at: number; samples: Channels }

const banks: Partial<Record<Rank, Channels>> = {}
let impulse: Channels | undefined
let mixer: ReturnType<typeof createMixer> | undefined
let current = 0
const port = self as unknown as {
  onmessage: (e: MessageEvent<Order>) => void
  postMessage: (piece: Piece, transfer: ArrayBuffer[]) => void
}
port.onmessage = ({ data }) => {
  if (data.kind === 'bank') banks[data.rank] = data.samples
  else if (data.kind === 'start') {
    current = data.id
    mixer = createMixer(data.rate, banks, (impulse ??= churchImpulse(data.rate)), data.room)
  } else if (mixer && data.id === current) {
    data.notes.forEach(mixer.add)
    const at = mixer.time(),
      made: Channels[] = []
    while (mixer.time() < data.until - 0.001) made.push(mixer.next())
    const samples = [0, 1].map((c) => {
      const x = new Float32Array(made.length * BLOCK)
      made.forEach((m, i) => x.set(m[c], i * BLOCK))
      return x
    }) as Channels
    port.postMessage({ id: current, at, samples }, samples.map((x) => x.buffer as ArrayBuffer))
  }
}
