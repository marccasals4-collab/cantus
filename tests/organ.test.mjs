import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('Els dos registres cobreixen cinc octaves amb bucles dins de cada mostra', () => {
  const file = (name) => readFileSync(new URL('../src/pipes/' + name, import.meta.url))
  const ends = JSON.parse(file('loops.json').toString())
  for (const rank of ['suau', 'ple']) {
    for (let bank = 0; bank < 3; bank++) {
      const key = rank + bank
      const samples = file(key + '.mp3')
      assert.equal(samples.subarray(0, 3).toString(), 'ID3')
      assert.ok(samples.length > 480000)
      assert.equal(ends[key].length, 7)
      for (const frame of ends[key]) {
        assert.ok(frame / 44100 > 1.12 && frame / 44100 < 3.5)
      }
    }
  }
})

test('Cada registre té 21 perfils de 20 harmònics normalitzats', () => {
  const ranks = JSON.parse(readFileSync(new URL('../src/pipes/ranks.json', import.meta.url)))
  for (const name of ['suau', 'ple']) {
    assert.equal(ranks[name].length, 21)
    for (const profile of ranks[name]) {
      assert.equal(profile.length, 20)
      assert.ok(profile.every(x => Number.isFinite(x) && x >= 0))
      assert.ok(Math.abs(Math.hypot(...profile) - 1) < 0.001)
    }
  }
})

test('El banc té tres registres complets, marge de volum i bucles continus', () => {
  const b = readFileSync(new URL('../src/pipes/organ.wav', import.meta.url))
  assert.equal(b.readUInt32LE(24), 22050)
  assert.equal(b.length, 44 + 63 * 44100 * 2)
  for (let i = 0; i < 63; i++) {
    const sample = j => b.readInt16LE(44 + (44100*i+j)*2)
    let peak = 0, step = 0
    for (let j = 1; j < 44100; j++) {
      peak = Math.max(peak, Math.abs(sample(j)))
      step = Math.max(step, Math.abs(sample(j)-sample(j-1)))
    }
    assert.ok(peak > 8000 && peak < 32000)
    assert.ok(Math.abs(sample(44099)-sample(11025)) <= step+2)
  }
})
