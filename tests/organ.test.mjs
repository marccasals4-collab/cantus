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
