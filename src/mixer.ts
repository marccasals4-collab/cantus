// Barreja l’orgue fora del fil d’àudio. El mòbil només ha de reproduir blocs ja fets.
import ranks from './pipes/ranks.json' with { type: 'json' }

export type Rank = keyof typeof ranks
export type Channels = [Float32Array, Float32Array]
// Temps en segons des del començament de la reproducció.
export type Note = { rank: Rank; midi: number; at: number; length: number; gain: number }
type Voice = {
  bank: Channels
  start: number
  end: number // Quan es deixa la tecla.
  stop: number
  position: number
  from: number
  to: number
  speed: number
  loud: number
  tail: number
  strength: number
  last: number
}

// Transformada ràpida de Fourier, en base 2 i sobre la mateixa memòria.
export function transform(size: number) {
  const cos = new Float32Array(size / 2),
    sin = new Float32Array(size / 2),
    swap = new Uint32Array(size)
  for (let i = 0; i < size / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / size)
    sin[i] = Math.sin((2 * Math.PI * i) / size)
  }
  for (let i = 1; i < size; i++) swap[i] = (swap[i >> 1] >> 1) | (i & 1 ? size >> 1 : 0)
  return (re: Float32Array, im: Float32Array) => {
    for (let i = 0; i < size; i++) {
      const j = swap[i]
      if (j > i) {
        const a = re[i],
          b = im[i]
        re[i] = re[j]
        im[i] = im[j]
        re[j] = a
        im[j] = b
      }
    }
    for (let half = 1; half < size; half *= 2) {
      const step = size / half / 2
      for (let k = 0; k < size; k += 2 * half)
        for (let i = k, w = 0; i < k + half; i++, w += step) {
          const j = i + half,
            c = cos[w],
            s = sin[w],
            x = re[j] * c + im[j] * s,
            y = im[j] * c - re[j] * s
          re[j] = re[i] - x
          im[j] = im[i] - y
          re[i] += x
          im[i] += y
        }
    }
  }
}

// Nau d’església: la cua s’enfosqueix a mesura que s’apaga, sense ecos marcats.
export function churchImpulse(rate: number): Channels {
  let seed = 937
  const channel = () => {
    const samples = new Float32Array(Math.ceil(rate * 2.8))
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
    return samples
  }
  return [channel(), channel()]
}

export const BLOCK = 4096

// Convolució per blocs iguals. Els dos canals es transformen alhora, com a part real i imaginària.
export function createRoom([left, right]: Channels) {
  const size = BLOCK * 2,
    fft = transform(size)
  const count = Math.ceil(left.length / BLOCK)
  type Spectrum = { re: Float32Array; im: Float32Array }
  const blank = (): Spectrum => ({ re: new Float32Array(size), im: new Float32Array(size) })
  const split = (x: Float32Array, p: number) => {
    const s = blank()
    s.re.set(x.subarray(p * BLOCK, (p + 1) * BLOCK))
    fft(s.re, s.im)
    return s
  }
  const walls = Array.from({ length: count }, (_, p) => [split(left, p), split(right, p)] as const)
  const past = Array.from({ length: count }, blank)
  let turn = 0
  const before = blank(),
    sum = blank()
  // Suma la ressonància del bloc d’entrada a la sortida.
  return (input: Channels, output: Channels) => {
    turn = (turn + count - 1) % count
    const now = past[turn]
    now.re.set(before.re.subarray(0, BLOCK))
    now.im.set(before.im.subarray(0, BLOCK))
    now.re.set(input[0], BLOCK)
    now.im.set(input[1], BLOCK)
    before.re.set(input[0])
    before.im.set(input[1])
    fft(now.re, now.im)
    sum.re.fill(0)
    sum.im.fill(0)
    for (let p = 0; p < count; p++) {
      const x = past[(turn + p) % count],
        [a, b] = walls[p]
      for (let k = 0; k <= BLOCK; k++) {
        const m = (size - k) % size
        // Separa l’espectre de cada canal, el multiplica i els torna a ajuntar.
        const lr = (x.re[k] + x.re[m]) / 2,
          li = (x.im[k] - x.im[m]) / 2,
          rr = (x.im[k] + x.im[m]) / 2,
          ri = (x.re[m] - x.re[k]) / 2
        const ar = lr * a.re[k] - li * a.im[k],
          ai = lr * a.im[k] + li * a.re[k],
          br = rr * b.re[k] - ri * b.im[k],
          bi = rr * b.im[k] + ri * b.re[k]
        sum.re[k] += ar - bi
        sum.im[k] += ai + br
        if (m !== k) {
          sum.re[m] += ar + bi
          sum.im[m] += br - ai
        }
      }
    }
    // Inversa amb la mateixa transformada: es conjuga abans i després.
    for (let k = 0; k < size; k++) sum.im[k] = -sum.im[k]
    fft(sum.re, sum.im)
    for (let i = 0; i < BLOCK; i++) {
      output[0][i] += sum.re[BLOCK + i] / size
      output[1][i] -= sum.im[BLOCK + i] / size
    }
  }
}

export function createMixer(rate: number, banks: Partial<Record<Rank, Channels>>, impulse: Channels, wet: number) {
  const room = createRoom(impulse)
  const ramp = Math.round(rate * 0.04)
  let voices: Voice[] = [],
    frame = 0
  // Els baixos no van a la ressonància perquè els acords seguits es distingeixin.
  const w = (2 * Math.PI * 170) / rate,
    alpha = Math.sin(w) / (2 * 10 ** (-3 / 20)),
    a0 = 1 + alpha
  const b0 = (1 + Math.cos(w)) / 2 / a0,
    a1 = (-2 * Math.cos(w)) / a0,
    a2 = (1 - alpha) / a0
  const memory = [new Float64Array(4), new Float64Array(4)]

  function add({ rank, midi, at, length, gain }: Note) {
    const bank = banks[rank]
    if (!bank) return
    const { level, pipes } = ranks[rank]
    const sample = pipes.reduce((a, b) => (Math.abs(b.key - midi) < Math.abs(a.key - midi) ? b : a))
    const speed = (440 * 2 ** ((midi - 69) / 12)) / sample.pitch
    const from = sample.loop[0] * rate,
      to = sample.loop[1] * rate
    const loud = gain * level * Math.max(0.5, Math.min(1, 1 - (midi - 62) * 0.012))
    const start = Math.max(frame, Math.round(at * rate))
    const end = start + Math.round(Math.max(0.03, length) * rate)
    // En deixar la tecla sona el final gravat del mateix tub, en fase amb la nota.
    let position = sample.at * rate + (end - start) * speed
    if (position >= to) position = from + ((position - from) % (to - from))
    const period = rate / sample.pitch
    const ahead = (((position - sample.match * rate) % period) + period) % period
    const last = (sample.tail + sample.last) * rate - 3
    const tail = sample.tail * rate + ahead
    voices.push({
      bank,
      start,
      end,
      stop: end + Math.max(ramp, Math.floor((last - tail) / speed)),
      position: sample.at * rate,
      from,
      to,
      speed,
      loud,
      tail,
      strength: loud * Math.min(1, 0.3 + length / 0.35),
      last,
    })
  }

  function sound(v: Voice, [left, right]: Channels) {
    const [l, r] = v.bank
    const { speed, start, end, loud, strength, from, to, last } = v
    const held = Math.min(BLOCK, end + ramp - frame)
    let p = v.position
    for (let i = Math.max(0, start - frame); i < held; i++) {
      const t = frame + i - end
      const g = t <= 0 ? loud : loud * (1 - t / ramp)
      const k = p | 0,
        f = p - k
      left[i] += (l[k] + (l[k + 1] - l[k]) * f) * g
      right[i] += (r[k] + (r[k + 1] - r[k]) * f) * g
      p += speed
      if (p >= to) p -= to - from
    }
    v.position = p
    p = v.tail
    for (let i = Math.max(0, end - frame); i < BLOCK && p < last; i++) {
      const t = frame + i - end
      const g = t >= ramp ? strength : (strength * t) / ramp
      const k = p | 0,
        f = p - k
      left[i] += (l[k] + (l[k + 1] - l[k]) * f) * g
      right[i] += (r[k] + (r[k + 1] - r[k]) * f) * g
      p += speed
    }
    v.tail = p
  }

  // Cada crida fa el bloc següent. Les notes s’han d’haver afegit abans.
  function next(): Channels {
    const out: Channels = [new Float32Array(BLOCK), new Float32Array(BLOCK)]
    for (const v of voices) if (v.start < frame + BLOCK) sound(v, out)
    const send = out.map((x, c) => {
      const y = new Float32Array(BLOCK),
        m = memory[c]
      for (let i = 0; i < BLOCK; i++) {
        const value = b0 * (x[i] - 2 * m[0] + m[1]) - a1 * m[2] - a2 * m[3]
        m[1] = m[0]
        m[0] = x[i]
        m[3] = m[2]
        m[2] = value
        y[i] = value * wet
      }
      return y
    }) as Channels
    room(send, out)
    frame += BLOCK
    voices = voices.filter((v) => v.stop > frame)
    return out
  }
  return { add, next, time: () => frame / rate }
}
