import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const file = (name) => readFileSync(new URL('../src/pipes/' + name, import.meta.url))
const ranks = JSON.parse(file('ranks.json').toString())

test('Els quatre registres cobreixen cinc octaves amb bucle i final dins del fitxer', () => {
  assert.deepEqual(Object.keys(ranks), ['cant', 'dolc', 'bordo', 'ple'])
  for (const [name, { level, pipes }] of Object.entries(ranks)) {
    const flac = file(name + '.flac')
    assert.equal(flac.subarray(0, 4).toString(), 'fLaC')
    const info = flac.readBigUInt64BE(18)
    const rate = Number(info >> 44n)
    assert.equal(rate, 32000)
    assert.equal(Number((info >> 41n) & 7n) + 1, 2)
    const seconds = Number(info & 0xfffffffffn) / rate
    assert.ok(level > 1 && level < 6)
    assert.equal(pipes.length, 12)
    let before = 0
    for (const p of pipes) {
      assert.ok(p.at >= before && p.at < p.loop[0] && p.loop[0] < p.match && p.match < p.loop[1])
      assert.ok(p.loop[1] < p.tail && p.last > 1.4)
      before = p.tail + p.last
      assert.ok(before <= seconds + 0.001)
      // Afinació dins de 25 cents i bucle amb un nombre enter de períodes.
      assert.ok(Math.abs(1200 * Math.log2(p.pitch / (440 * 2 ** ((p.key - 69) / 12)))) < 25)
      const cycles = (p.loop[1] - p.loop[0]) * p.pitch
      assert.ok(Math.abs(cycles - Math.round(cycles)) < 0.05)
    }
    for (let midi = 36; midi <= 96; midi++) assert.ok(pipes.some((p) => Math.abs(p.key - midi) <= 6))
  }
})
