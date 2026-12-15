import test from 'node:test'
import assert from 'node:assert/strict'
import { generate, patterns } from '../src/harmony.ts'
import { initial } from '../src/examples.ts'
import { keyLabel, mod, barAt } from '../src/music.ts'

test('Armadures, transposició i inici de compàs', () => {
  assert.equal(keyLabel({ key: 7, minor: false }, -2), 'Fa M')
  assert.equal(keyLabel({ key: 9, minor: true }, -12), 'La m')
  assert.equal(barAt([0, 1, 5, 9], 4.99), 1)
  assert.equal(barAt([0, 1, 5, 9], 5), 2)
})
test('Les progressions tenen tríades tancades i durades coherents en les 24 tonalitats', () => {
  for (let tonic = 0; tonic < 12; tonic++)
    for (const minor of [true, false])
      for (const i of patterns.keys()) {
        const { list, tones, end } = generate(tonic, minor, i, 3)
        assert.equal(tones.length, list.length * 3)
        assert.equal(end, list.length * 3)
        assert.deepEqual(
          list[0].notes.map((n) => mod(n - tonic)).sort((a, b) => a - b),
          [0, minor ? 3 : 4, 7],
        )
        list.forEach(({ notes }, j) => {
          assert.equal(new Set(notes).size, 3)
          assert.ok(notes[2] - notes[0] < 12)
          assert.ok(notes[0] >= 43 && notes[2] <= 62)
          if (j) notes.forEach((v, k) => assert.ok(Math.abs(v - list[j - 1].notes[k]) <= 6))
        })
      }
})
test('Els vuit exemples tenen lletra i dues mans sincronitzades', () => {
  const { songs } = initial()
  assert.equal(songs.length, 8)
  for (const { xml } of songs)
    for (const [bar] of xml.matchAll(/<measure .*?<\/measure>/g)) {
      const [treble, bass] = bar.split(/<backup>.*?<\/backup>/)
      const ticks = (staff) =>
        [...staff.matchAll(/<note>(.*?)<\/note>/g)].reduce(
          (t, [n]) => t + (n.includes('<chord/>') ? 0 : +n.match(/<duration>(\d+)/)[1]),
          0,
        )
      assert.equal(ticks(treble), ticks(bass))
      assert.equal(treble.match(/<note>/g).length, treble.match(/<lyric>/g).length)
    }
})
