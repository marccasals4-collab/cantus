import test from 'node:test'
import assert from 'node:assert/strict'
import { BLOCK, createMixer, createRoom, transform } from '../src/mixer.ts'
import ranks from '../src/pipes/ranks.json' with { type: 'json' }

test('La ressonància per blocs dona el mateix que la convolució directa en cada canal', () => {
  const length = BLOCK * 2 + 700
  const noise = (seed) => Float32Array.from({ length }, (_, i) => Math.sin(i * i * seed) / (1 + i / 900))
  const walls = [noise(0.37), noise(0.83)]
  const input = [new Float32Array(BLOCK * 4), new Float32Array(BLOCK * 4)]
  for (const [c, i, v] of [[0, 5, 1], [0, 4100, -0.5], [1, 77, 0.8], [1, 9000, 0.3]]) input[c][i] = v
  const room = createRoom(walls),
    out = [new Float32Array(BLOCK * 4), new Float32Array(BLOCK * 4)]
  for (let b = 0; b < 4; b++) room(input.map((x) => x.slice(b * BLOCK, (b + 1) * BLOCK)), out.map((x) => x.subarray(b * BLOCK, (b + 1) * BLOCK)))
  for (const c of [0, 1])
    for (let i = 0; i < BLOCK * 4; i += 13) {
      let sum = 0
      input[c].forEach((v, j) => { if (v && i >= j) sum += v * (walls[c][i - j] || 0) })
      assert.ok(Math.abs(sum - out[c][i]) < 1e-4)
    }
})
test('La transformada d’un impuls és plana', () => {
  const re = new Float32Array(16), im = new Float32Array(16)
  re[0] = 1
  transform(16)(re, im)
  assert.ok(re.every((x) => x === 1) && im.every((x) => x === 0))
})
test('Una nota no fa salts en començar, en el bucle, en passar de bloc ni en acabar', () => {
  const rate = 32000
  const pipes = ranks.cant.pipes, last = pipes.at(-1)
  const bank = [0, 1].map(() => new Float32Array(Math.ceil((last.tail + last.last) * rate) + 8))
  // Un to pur a cada nota, amb la fase que esperen el bucle i el final.
  for (const p of pipes) {
    const w = (2 * Math.PI * p.pitch) / rate
    const wave = (t) => Math.sin(w * (t - p.match * rate)) / ranks.cant.level
    for (let i = Math.ceil(p.at * rate); i < p.loop[1] * rate + 40; i++)
      for (const b of bank) b[i] = wave(i) * Math.min(1, (i - p.at * rate) / 300)
    for (let i = Math.floor(p.tail * rate); i < (p.tail + p.last) * rate; i++)
      for (const b of bank) b[i] = Math.sin(w * (i - p.tail * rate)) / ranks.cant.level * Math.max(0, 1 - (i / rate - p.tail) / (p.last - 0.01))
  }
  const mixer = createMixer(rate, { cant: bank }, [new Float32Array(BLOCK), new Float32Array(BLOCK)], 0)
  mixer.add({ rank: 'cant', midi: 60, at: 0.1, length: 3.3, gain: 0.5 })
  const sound = []
  while (mixer.time() < 6) sound.push(...mixer.next()[0])
  const steady = sound.slice(rate, rate * 2)
  const peak = Math.max(...steady.map(Math.abs))
  const step = Math.max(...steady.slice(1).map((x, i) => Math.abs(x - steady[i])))
  assert.ok(peak > 0.4 && peak <= 0.51)
  for (let i = 1; i < sound.length; i++) assert.ok(Math.abs(sound[i] - sound[i - 1]) <= step * 1.05, String(i / rate))
  // Al pas de la nota al final no hi ha cap forat.
  const join = sound.slice(Math.round(3.39 * rate), Math.round(3.45 * rate))
  assert.ok(Math.max(...join.map(Math.abs)) > peak * 0.9 && Math.max(...join.slice(0, 900).map(Math.abs)) > peak * 0.9)
  assert.ok(Math.max(...sound.slice(-1000).map(Math.abs)) < 1e-6)
})
